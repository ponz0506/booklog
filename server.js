// ローカル確認用
require('dotenv').config();

const express = require('express');
const { Pool } = require('pg'); // PostgreSQL用ライブラリ
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');

const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, '.')));

// Renderの環境変数から接続情報を取得、なければローカル用
const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : false
});

// DB接続確認
pool.connect()
    .then(() => console.log('PostgreSQL Connected!'))
    .catch(err => console.error('Connection error', err.stack));

// --- API Endpoints ---

// 1. ログイン
app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;
    try {
        // Postgresではプレースホルダーに $1, $2... を使う
        const result = await pool.query('SELECT id, username FROM users WHERE username = $1 AND password = $2', [username, password]);
        if (result.rows.length > 0) {
            // Postgresはカラム名が小文字になることが多いので注意
            res.json({ success: true, user: { Id: result.rows[0].id, Username: result.rows[0].username } });
        } else {
            res.status(401).json({ success: false, message: 'Invalid credentials' });
        }
    } catch (err) { res.status(500).send(err.message); }
});

// 2. 登録
app.post('/api/register', async (req, res) => {
    const { username, password } = req.body;
    try {
        const check = await pool.query('SELECT id FROM users WHERE username = $1', [username]);
        if (check.rows.length > 0) return res.status(400).json({ message: 'Exists' });
        
        await pool.query('INSERT INTO users (username, password) VALUES ($1, $2)', [username, password]);
        res.json({ success: true });
    } catch (err) { res.status(500).send(err.message); }
});

// 3. データ取得
app.get('/api/books/:userId', async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM books WHERE userid = $1 ORDER BY order_index ASC', [req.params.userId]);
        const books = result.rows.map(b => ({
            id: b.id, title: b.title, author: b.author,
            // 日付の処理
            date: b.readdate ? new Date(b.readdate).toISOString().split('T')[0] : '',
            rating: b.rating, comment: b.comment, color: b.color
        }));
        res.json(books);
    } catch (err) { res.status(500).send(err.message); }
});

// 4. 追加
app.post('/api/books', async (req, res) => {
    const { userId, title, author, date, rating, comment, color } = req.body;
    try {
        await pool.query(
            'INSERT INTO books (userid, title, author, readdate, rating, comment, color, order_index) VALUES ($1, $2, $3, $4, $5, $6, $7, 99999)',
            [userId, title, author, date, rating, comment, color]
        );
        res.json({ success: true });
    } catch (err) { res.status(500).send(err.message); }
});

// 5. 編集
app.put('/api/books/:id', async (req, res) => {
    const { title, author, date, rating, comment } = req.body;
    try {
        await pool.query(
            'UPDATE books SET title=$1, author=$2, readdate=$3, rating=$4, comment=$5 WHERE id=$6',
            [title, author, date, rating, comment, req.params.id]
        );
        res.json({ success: true });
    } catch (err) { res.status(500).send(err.message); }
});

// 6. 削除
app.delete('/api/books/:id', async (req, res) => {
    try {
        await pool.query('DELETE FROM books WHERE id=$1', [req.params.id]);
        res.json({ success: true });
    } catch (err) { res.status(500).send(err.message); }
});

// 7. ユーザー削除 (アカウント削除)
app.delete('/api/users/:id', async (req, res) => {
    const userId = req.params.id;
    try {
        // 重要: 外部キー制約があるため、先に「そのユーザーの本」を全て削除する
        await pool.query('DELETE FROM books WHERE userid = $1', [userId]);
        
        // その後、ユーザー自身を削除する
        await pool.query('DELETE FROM users WHERE id = $1', [userId]);
        
        res.json({ success: true });
    } catch (err) { 
        res.status(500).send(err.message); 
    }
});

// 8. 並び替え (追加)
// クライアントから送られたidと新しいorder_indexのペアをDBに保存
app.put('/api/books/reorder', async (req, res) => {
    const updates = req.body; // 例: [{id: 1, order_index: 0}, {id: 3, order_index: 1}, ...]
    try {
        const client = await pool.connect();
        try {
            await client.query('BEGIN'); // トランザクション開始
            
            for (const update of updates) {
                // order_index を更新
                await client.query(
                    'UPDATE books SET order_index = $1 WHERE id = $2',
                    [update.order_index, update.id]
                );
            }
            
            await client.query('COMMIT'); // トランザクション完了
            res.json({ success: true });
        } catch (e) {
            await client.query('ROLLBACK'); // エラー時ロールバック
            throw e;
        } finally {
            client.release();
        }
    } catch (err) { res.status(500).send(err.message); }
});

// テーブル作成用エンドポイント（デプロイ後、一度だけブラウザで /setup にアクセスして実行する）
app.get('/setup', async (req, res) => {
    try {
        // [修正] booksテーブルに order_index カラムを追加（存在しない場合のみ）
        await pool.query(`
            -- 既存のテーブルに対して order_index カラムを追加する
            ALTER TABLE books ADD COLUMN IF NOT EXISTS order_index INT DEFAULT 99999;
        `);

        // 既存のデータがあれば、order_index に ID を設定して並び順を初期化
        // 既に値が設定されているレコードには影響しません。
        await pool.query('UPDATE books SET order_index = id WHERE order_index IS NULL OR order_index = 99999'); 

        res.send('Database schema updated: order_index column added.');
    } catch (err) { 
        console.error("Setup Error:", err); // エラーログを追加
        res.status(500).send(`Database setup failed: ${err.message}`); 
    }
});

app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));