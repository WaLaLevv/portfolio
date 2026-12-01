/* นาฬิกาเวลาไทย (GMT+7) ขวาสุดของ navbar — ใช้ร่วมกันทุกหน้า
   แสดงเป็นแบบ 12 ชั่วโมง เช่น 10:00PM  (ใช้เวลาไทยเสมอ ไม่ว่าเครื่องจะตั้งโซนเวลาอะไร) */
(function () {
    const nav = document.querySelector('.nav-container');
    if (!nav) return;

    const el = document.createElement('time');
    el.className = 'nav-clock';
    el.title = 'เวลาประเทศไทย (GMT+7)';
    nav.append(el);

    const fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Bangkok',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true
    });

    let timer;
    function tick() {
        clearTimeout(timer);
        const p = Object.fromEntries(fmt.formatToParts(new Date()).map(x => [x.type, x.value]));
        el.textContent = p.hour + ':' + p.minute + p.dayPeriod;     // เช่น 10:00PM
        timer = setTimeout(tick, 60000 - (Date.now() % 60000) + 50); // อัปเดตทุกต้นนาที
    }

    document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
    tick();
})();