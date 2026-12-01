/* ---------- notes page logic (Firebase) ----------
   โน้ตเก็บใน Firestore (ทุกคนเห็นร่วมกัน, อัปเดตสดๆ)
   เจ้าของเว็บล็อกอินด้วย Firebase Auth: เปิด notes.html#owner  /  ออก: notes.html#logout
*/
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
    getFirestore, collection, addDoc, deleteDoc, doc,
    onSnapshot, query, orderBy, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import {
    getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { firebaseConfig, OWNER_EMAIL } from './firebase-config.js';

const MAX_NOTES_PER_VISITOR_PER_DAY = 5;
const COLORS = ['#fff3a8', '#ffd1dc', '#c8f0d4', '#cfe5ff', '#e6d6ff', '#ffe0b8'];

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

const main = document.querySelector('main');
const board = document.getElementById('board');
const dialog = document.getElementById('note-dialog');
const form = document.getElementById('note-form');
const nameInput = document.getElementById('note-name');
const msgInput = document.getElementById('note-message');
const count = document.getElementById('note-count');

let notes = [];
let isOwner = false;

/* ---- owner (Firebase Auth) ---- */
onAuthStateChanged(auth, (user) => {
    isOwner = !!user && user.email === OWNER_EMAIL;
    document.body.classList.toggle('owner', isOwner);
});

// แปลง error ของ Firebase Auth เป็นข้อความที่บอกสาเหตุจริง
function loginErrorMessage(err) {
    const code = (err && err.code) || 'unknown';
    const reasons = {
        'auth/invalid-credential': 'อีเมลหรือรหัสผ่านไม่ถูกต้อง',
        'auth/wrong-password': 'รหัสผ่านไม่ถูกต้อง',
        'auth/user-not-found': 'ไม่พบบัญชีนี้ใน Firebase (เช็กอีเมลใน Authentication > Users)',
        'auth/invalid-email': 'รูปแบบอีเมลใน firebase-config.js ไม่ถูกต้อง',
        'auth/operation-not-allowed': 'ยังไม่ได้เปิด Email/Password (Authentication > Sign-in method)',
        'auth/unauthorized-domain': 'โดเมนนี้ยังไม่ได้เพิ่มใน Authorized domains (Authentication > Settings)',
        'auth/too-many-requests': 'ลองผิดหลายครั้งเกินไป รอสักพักแล้วลองใหม่',
        'auth/network-request-failed': 'เชื่อมต่ออินเทอร์เน็ตไม่ได้',
        'auth/api-key-not-valid': 'apiKey ใน firebase-config.js ไม่ถูกต้อง',
        'auth/invalid-api-key': 'apiKey ใน firebase-config.js ไม่ถูกต้อง'
    };
    return 'ล็อกอินไม่สำเร็จ: ' + (reasons[code] || 'ไม่ทราบสาเหตุ') + '\n(' + code + ')';
}

function clearHash() { history.replaceState(null, '', location.pathname); }

async function handleHash() {
    if (location.hash === '#logout') {
        await signOut(auth);
        clearHash();
        return;
    }
    if (location.hash === '#owner') {
        await auth.authStateReady();           // รอให้ล็อกอินเดิม (ถ้ามี) โหลดเสร็จก่อน
        clearHash();
        if (isOwner) return;
        const pw = prompt('รหัสเจ้าของเว็บ');
        if (pw === null) return;
        try { await signInWithEmailAndPassword(auth, OWNER_EMAIL, pw); }
        catch (err) {
            console.error(err);
            alert(loginErrorMessage(err));
        }
    }
}
window.addEventListener('hashchange', handleHash);
handleHash();

/* ---- render ---- */
function hash(str) {
    let h = 0;
    for (const ch of str) h = (h * 31 + ch.charCodeAt(0)) | 0;
    return Math.abs(h);
}

function formatDate(ts) {
    return new Date(ts).toLocaleString('th-TH', {
        day: 'numeric', month: 'short', year: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false
    });
}

function noteEl(n, no) {
    const h = hash(n.id);
    const el = document.createElement('article');
    el.className = 'note';
    el.style.setProperty('--c', COLORS[h % COLORS.length]);
    el.style.setProperty('--r', ((h % 7) - 3) + 'deg');

    const del = document.createElement('button');
    del.className = 'note-del';
    del.type = 'button';
    del.setAttribute('aria-label', 'ลบโน้ต');
    del.textContent = '×';
    del.addEventListener('click', async () => {
        if (!confirm('ลบโน้ตนี้?')) return;
        try { await deleteDoc(doc(db, 'notes', n.id)); }
        catch (err) { console.error(err); alert('ลบไม่สำเร็จ (ต้องล็อกอินเป็นเจ้าของเว็บ)'); }
    });

    const msg = document.createElement('p');
    msg.className = 'note-msg';
    msg.textContent = n.message;           // textContent = กัน XSS

    const name = document.createElement('p');
    name.className = 'note-name';
    name.textContent = '— ' + n.name;

    const noLabel = document.createElement('span');
    noLabel.textContent = 'โน้ตที่ ' + no;

    const when = document.createElement('span');
    when.textContent = formatDate(n.createdAt);

    const date = document.createElement('p');
    date.className = 'note-date';
    date.append(noLabel, when);

    const top = document.createElement('div');
    top.append(msg, name);
    el.append(del, top, date);
    return el;
}

function render() {
    // เลขโน้ต: เก่าสุด = 1, ใหม่สุด = จำนวนทั้งหมด
    board.replaceChildren(...notes.map((n, i) => noteEl(n, notes.length - i)));
    main.classList.remove('loading');
    main.classList.toggle('has-notes', notes.length > 0);
}

/* ---- realtime: โน้ตใหม่/ที่ถูกลบ จะอัปเดตบนทุกเครื่องทันที ---- */
const q = query(collection(db, 'notes'), orderBy('createdAt', 'desc'));
onSnapshot(q, (snap) => {
    notes = snap.docs.map((d) => {
        const data = d.data({ serverTimestamps: 'estimate' });
        return {
            id: d.id,
            name: data.name,
            message: data.message,
            createdAt: data.createdAt && data.createdAt.toMillis ? data.createdAt.toMillis() : Date.now()
        };
    });
    render();
}, (err) => {
    console.error(err);
    main.classList.remove('loading');
    const p = document.createElement('p');
    p.className = 'board-msg';
    p.textContent = 'โหลดโน้ตไม่สำเร็จ ลองรีเฟรชอีกครั้งนะ ^^';
    board.replaceChildren(p);
});

/* ---- add note ---- */
function openDialog() {
    form.reset();
    count.textContent = '0';
    dialog.showModal();
    nameInput.focus();
}
document.getElementById('add-btn').addEventListener('click', openDialog);
document.getElementById('prompt-btn').addEventListener('click', openDialog);
document.getElementById('cancel-btn').addEventListener('click', () => dialog.close());
msgInput.addEventListener('input', () => { count.textContent = msgInput.value.length; });

form.addEventListener('submit', async (e) => {
    const name = nameInput.value.trim();
    const message = msgInput.value.trim();
    if (!name || !message) { e.preventDefault(); return; }

    // กันสแปมเบาๆ ฝั่งเบราว์เซอร์ (เจ้าของเว็บส่งได้ไม่จำกัด)
    const today = new Date().toDateString();
    const sent = JSON.parse(localStorage.getItem('dream-sent') || '{}');
    const sentToday = sent.day === today ? sent.n : 0;
    if (!isOwner && sentToday >= MAX_NOTES_PER_VISITOR_PER_DAY) {
        e.preventDefault();
        alert('วันนี้ส่งครบแล้ว ลองใหม่พรุ่งนี้นะ ^^');
        return;
    }

    try {
        await addDoc(collection(db, 'notes'), { name, message, createdAt: serverTimestamp() });
        if (!isOwner) localStorage.setItem('dream-sent', JSON.stringify({ day: today, n: sentToday + 1 }));
    } catch (err) {
        console.error(err);
        alert('ส่งโน้ตไม่สำเร็จ ลองใหม่อีกครั้งนะ ^^');
    }
});