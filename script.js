/**
 * BookLog Application Logic (DB Connected)
 */

let currentUser = sessionStorage.getItem('bookLogCurrentUser');
let currentUserId = sessionStorage.getItem('bookLogCurrentUserId');
let books = [];
const colors = ['#ef5350', '#ab47bc', '#5c6bc0', '#42a5f5', '#26a69a', '#66bb6a', '#ffa726', '#ff7043', '#8d6e63', '#78909c'];

// APIのURL (相対パス指定により、ローカルでもRenderでも自動的にサーバーに向く)
const API_URL = '/api';

const loginScreen = document.getElementById('login-screen');
const appContainer = document.getElementById('app-container');
const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');
const navLogout = document.getElementById('nav-logout');
const displayUsername = document.getElementById('display-username');

if (currentUser && currentUserId) {
    initApp();
} else {
    loginScreen.style.display = 'flex';
}

// --- Login & Register ---
document.getElementById('go-to-register').addEventListener('click', () => {
    loginForm.style.display = 'none'; registerForm.style.display = 'block';
    document.getElementById('register-error').textContent = '';
});
document.getElementById('go-to-login').addEventListener('click', () => {
    registerForm.style.display = 'none'; loginForm.style.display = 'block';
    document.getElementById('login-error').textContent = '';
});

// ログイン処理
document.getElementById('btn-do-login').addEventListener('click', async () => {
    const u = document.getElementById('login-username').value;
    const p = document.getElementById('login-password').value;
    
    try {
        const res = await fetch(`${API_URL}/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: u, password: p })
        });
        const data = await res.json();
        
        if (data.success) {
            currentUser = data.user.Username; // サーバーからの返却値に合わせて大文字小文字注意
            currentUserId = data.user.Id;
            sessionStorage.setItem('bookLogCurrentUser', currentUser);
            sessionStorage.setItem('bookLogCurrentUserId', currentUserId);
            loginScreen.style.display = 'none';
            initApp();
        } else {
            throw new Error('ログイン失敗');
        }
    } catch (e) {
        const err = document.getElementById('login-error');
        err.textContent = 'ユーザー名またはパスワードが違います';
        err.style.display = 'block';
    }
});

// 登録処理
document.getElementById('btn-do-register').addEventListener('click', async () => {
    const u = document.getElementById('reg-username').value;
    const p = document.getElementById('reg-password').value;
    if(!u || !p) return alert('入力してください');

    try {
        const res = await fetch(`${API_URL}/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: u, password: p })
        });
        const data = await res.json();
        if(data.success) {
            alert('登録完了！ログインしてください。');
            registerForm.style.display = 'none'; loginForm.style.display = 'block';
        } else {
            throw new Error('登録エラー');
        }
    } catch(e) {
        document.getElementById('register-error').textContent = 'そのユーザー名は使用されています';
        document.getElementById('register-error').style.display = 'block';
    }
});

navLogout.addEventListener('click', () => {
    if(confirm('ログアウトしますか？')) {
        sessionStorage.clear();
        location.reload();
    }
});

// --- Main App ---
async function initApp() {
    appContainer.style.display = 'flex';
    displayUsername.textContent = currentUser;
    await fetchBooks();
}

async function fetchBooks() {
    try {
        const res = await fetch(`${API_URL}/books/${currentUserId}`);
        books = await res.json();
        renderAll();
    } catch(e) { console.error(e); }
}

const bookshelfEl = document.getElementById('bookshelf');
const listBodyEl = document.getElementById('book-list-body');
const createModal = document.getElementById('create-modal');
const navCreate = document.getElementById('nav-create');
const btnSave = document.getElementById('btn-save');
const btnCancel = document.getElementById('btn-cancel');

navCreate.addEventListener('click', () => {
    document.getElementById('input-date').valueAsDate = new Date();
    document.getElementById('input-comment').value = '';
    createModal.style.display = 'flex';
});
btnCancel.addEventListener('click', () => { createModal.style.display = 'none'; });

// 保存処理
btnSave.addEventListener('click', async () => {
    const title = document.getElementById('input-title').value;
    const author = document.getElementById('input-author').value;
    const date = document.getElementById('input-date').value;
    const rating = document.getElementById('input-rating').value;
    const comment = document.getElementById('input-comment').value;

    if (!title) return alert('タイトルは必須です');

    const newBook = {
        userId: currentUserId,
        title, author, date, 
        rating: parseInt(rating), 
        comment,
        color: colors[Math.floor(Math.random() * colors.length)]
    };

    await fetch(`${API_URL}/books`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newBook)
    });

    createModal.style.display = 'none';
    document.getElementById('input-title').value = '';
    document.getElementById('input-author').value = '';
    document.getElementById('input-comment').value = '';
    
    await fetchBooks();
});

function renderAll() { renderShelf(); renderList(); }

function renderShelf() {
    bookshelfEl.innerHTML = '';
    const rows = 4;
    const shelfRows = [];
    for(let i=0; i<rows; i++) {
        const row = document.createElement('div');
        row.className = 'shelf-row';
        new Sortable(row, { 
            group: 'shared-shelves', 
            animation: 150,
            onEnd: async function (evt) {
                // 並び替えが完了したときに、新しい順序をDBに保存
                await saveBookOrder();
            }
        });
        bookshelfEl.appendChild(row);
        shelfRows.push(row);
    }
    books.forEach((book, index) => {
        const rowIndex = Math.floor(index / 8);
        if (rowIndex < rows) {
            const bookEl = document.createElement('div');
            bookEl.className = 'book-spine';
            bookEl.style.backgroundColor = book.color;
            bookEl.textContent = book.title; 
            bookEl.addEventListener('click', () => openDetail(book.id));
            shelfRows[rowIndex].appendChild(bookEl);
        }
    });
}

// [追加] 並び順をサーバーに保存する処理
async function saveBookOrder() {
    const shelfRows = document.querySelectorAll('.shelf-row');
    let newOrder = [];
    let orderIndex = 0;

    // 全ての棚の行を順番に回り、新しい順序リストを作成
    shelfRows.forEach(row => {
        Array.from(row.children).forEach(bookEl => {
            const bookId = parseInt(bookEl.getAttribute('data-id'));
            if (bookId) {
                newOrder.push({ id: bookId, order_index: orderIndex });
                orderIndex++;
            }
        });
    });

    if (newOrder.length === 0) return;

    try {
        const res = await fetch(`${API_URL}/books/reorder`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newOrder)
        });
        
        if (res.ok) {
            // DB更新成功後、books配列も新しい順序で更新（リスト表示にも反映させるため）
            newOrder.forEach(item => {
                const book = books.find(b => b.id === item.id);
                if(book) {
                    book.order_index = item.order_index;
                }
            });
            // books配列を新しいorder_indexでソートし直す
            books.sort((a, b) => a.order_index - b.order_index);
            renderList(); // リスト表示も更新
            console.log('Book order saved successfully.');
        } else {
            throw new Error('Failed to save book order');
        }
    } catch (e) {
        console.error('Error saving book order:', e);
        // エラー時は本棚を再描画して元に戻す（DBから再取得）
        await fetchBooks(); 
    }
}

function renderList() {
    listBodyEl.innerHTML = '';
    books.forEach(book => {
        const tr = document.createElement('tr');
        let stars = ''; for(let i=0; i<5; i++) stars += i < book.rating ? '★' : '☆';
        tr.innerHTML = `<td class="title-cell">${book.title}</td><td>${book.author}</td><td>${book.date}</td><td class="star-rating">${stars}</td>`;
        tr.querySelector('.title-cell').addEventListener('click', (e) => { e.stopPropagation(); openDetail(book.id); });
        listBodyEl.appendChild(tr);
    });
}

// --- Detail & Edit ---
const detailModal = document.getElementById('detail-modal');
const bookWrapper = document.getElementById('book-3d-wrapper');
const bookCoverLeaf = document.getElementById('book-cover-leaf');
const faceFront = document.getElementById('face-front');
const coverTitle = document.getElementById('cover-title');
const coverAuthor = document.getElementById('cover-author');
const dTitle = document.getElementById('d-title');
const dAuthor = document.getElementById('d-author');
const dDate = document.getElementById('d-date');
const dRating = document.getElementById('d-rating');
const dComment = document.getElementById('d-comment');

const viewModeDiv = document.getElementById('view-mode');
const editModeDiv = document.getElementById('edit-mode');
const editTitle = document.getElementById('edit-title');
const editAuthor = document.getElementById('edit-author');
const editDate = document.getElementById('edit-date');
const editRating = document.getElementById('edit-rating');
const editComment = document.getElementById('edit-comment');

let currentDetailId = null;

function openDetail(id) {
    const book = books.find(b => b.id === id);
    if (!book) return;
    currentDetailId = id;
    viewModeDiv.style.display = 'flex'; editModeDiv.style.display = 'none';
    
    coverTitle.textContent = book.title; coverAuthor.textContent = book.author;
    faceFront.style.backgroundColor = book.color;
    dTitle.textContent = book.title; dAuthor.textContent = book.author;
    dDate.textContent = book.date;
    let stars = ''; for(let i=0; i<5; i++) stars += i < book.rating ? '★' : '☆';
    dRating.textContent = stars;
    dComment.textContent = (book.comment && book.comment.trim()) ? book.comment : "今の気持ちを書きのこそう";
    dComment.style.color = (book.comment && book.comment.trim()) ? "#555" : "#aaa";

    bookCoverLeaf.classList.remove('opened');
    bookCoverLeaf.classList.add('closed');
    bookWrapper.classList.remove('shifted');
    detailModal.style.opacity = '1';
    detailModal.style.display = 'flex';

    setTimeout(() => {
        bookCoverLeaf.classList.remove('closed');
        bookCoverLeaf.classList.add('opened');
        bookWrapper.classList.add('shifted');
    }, 100);
}

function closeDetail() {
    bookCoverLeaf.classList.remove('opened');
    bookCoverLeaf.classList.add('closed');
    bookWrapper.classList.remove('shifted');
    setTimeout(() => {
        detailModal.style.opacity = '0';
        setTimeout(() => { detailModal.style.display = 'none'; currentDetailId = null; }, 300);
    }, 600);
}
document.getElementById('btn-close').addEventListener('click', closeDetail);

// 削除処理
document.getElementById('btn-delete').addEventListener('click', async () => {
    if (currentDetailId && confirm('本当に削除しますか？')) {
        await fetch(`${API_URL}/books/${currentDetailId}`, { method: 'DELETE' });
        await fetchBooks();
        detailModal.style.display = 'none';
    }
});

// 編集画面切り替え
document.getElementById('btn-edit-mode').addEventListener('click', () => {
    const book = books.find(b => b.id === currentDetailId);
    if(!book) return;
    editTitle.value = book.title; editAuthor.value = book.author;
    editDate.value = book.date; editRating.value = book.rating;
    editComment.value = book.comment || '';
    viewModeDiv.style.display = 'none'; editModeDiv.style.display = 'flex';
});
document.getElementById('btn-cancel-edit').addEventListener('click', () => {
    viewModeDiv.style.display = 'flex'; editModeDiv.style.display = 'none';
});

// 編集保存
document.getElementById('btn-save-edit').addEventListener('click', async () => {
    if(!editTitle.value) return alert('タイトルは必須です');
    
    const updateData = {
        title: editTitle.value,
        author: editAuthor.value,
        date: editDate.value,
        rating: parseInt(editRating.value),
        comment: editComment.value
    };

    await fetch(`${API_URL}/books/${currentDetailId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updateData)
    });

    await fetchBooks();
    
    // 詳細画面の即時更新
    const book = books.find(b => b.id === currentDetailId); 
    // リロードせず閉じる
    closeDetail();
});

// --- Achieve ---
const achieveModal = document.getElementById('achieve-modal');
document.getElementById('nav-achieve').addEventListener('click', () => {
    updateAchieveUI();
    achieveModal.style.display = 'flex';
});
document.getElementById('btn-achieve-close').addEventListener('click', () => { achieveModal.style.display = 'none'; });

function updateAchieveUI() {
    // 実績ロジック（簡易版: books配列から計算）
    const count = books.length;
    const comments = books.filter(b => b.comment && b.comment.trim() !== '').length;
    const star5 = books.filter(b => b.rating === 5).length;
    
    const totalExp = (count * 20) + (comments * 10) + (star5 * 10);
    const level = 1 + Math.floor(totalExp / 100);
    const currentLevelExp = totalExp % 100;
    
    document.getElementById('level-val').textContent = level;
    document.getElementById('exp-val').textContent = totalExp;
    document.getElementById('exp-bar-fill').style.width = `${currentLevelExp}%`;
    
    const badgeGrid = document.getElementById('badge-grid');
    badgeGrid.innerHTML = '';
    
    const missions = [
        { icon: '🌱', name: 'はじめの一歩', desc: '1冊登録', check: count >= 1 },
        { icon: '📘', name: '読書家', desc: '5冊登録', check: count >= 5 },
        { icon: '✏️', name: '感想の達人', desc: '感想3回', check: comments >= 3 },
        { icon: '🌟', name: '最高評価', desc: '★5を1冊', check: star5 >= 1 }
    ];

    missions.forEach(m => {
        const badgeEl = document.createElement('div');
        badgeEl.className = `badge-card ${m.check ? 'unlocked' : 'locked'}`;
        badgeEl.innerHTML = `<div class="badge-icon">${m.icon}</div><div class="badge-name">${m.name}</div><div class="badge-desc">${m.desc}</div>`;
        badgeGrid.appendChild(badgeEl);
    });
}

// --- User Profile & Account Deletion ---
const userModal = document.getElementById('user-modal');
const profileUsername = document.getElementById('display-username'); // ヘッダーの名前
const userArea = document.querySelector('.user-area'); // ヘッダーのユーザーエリア全体

// ヘッダーのユーザーエリア（アイコンと名前）をクリックしたらモーダルを開く
// ※logoutボタンが反応しないように注意が必要ですが、今回はエリア全体に設定し、ログアウトボタンは別途動くようにします
// (ただし、既存のlogoutボタンのイベントが優先されるよう、アイコン部分のみにイベントをつけるのが安全です)

// アイコンとウェルカムメッセージ部分をクリック可能にする
const userIconTrigger = document.querySelector('.user-icon');
const welcomeMsgTrigger = document.querySelector('.welcome-msg');

function openUserProfile() {
    document.getElementById('profile-username').textContent = currentUser;
    userModal.style.display = 'flex';
}

userIconTrigger.addEventListener('click', openUserProfile);
welcomeMsgTrigger.addEventListener('click', openUserProfile);

// プロフィールを閉じる
document.getElementById('btn-close-profile').addEventListener('click', () => {
    userModal.style.display = 'none';
});

// アカウント削除処理
document.getElementById('btn-delete-account').addEventListener('click', async () => {
    const confirmMsg = "本当にアカウントを削除しますか？\n\n登録した本などのデータはすべて完全に削除され、復元できません。";
    
    if (confirm(confirmMsg)) {
        // 再確認（念のため）
        if (!confirm('本当に削除してよろしいですか？')) return;

        try {
            const res = await fetch(`${API_URL}/users/${currentUserId}`, {
                method: 'DELETE'
            });
            const data = await res.json();

            if (data.success) {
                alert('アカウントを削除しました。ご利用ありがとうございました。');
                // ログアウト処理と同様にセッションを消してリロード
                sessionStorage.clear();
                location.reload();
            } else {
                alert('削除に失敗しました。');
            }
        } catch (e) {
            console.error(e);
            alert('エラーが発生しました。');
        }
    }
});