// 과일 합체 연출
// 과일 단계(index)가 높을수록, 그리고 연속 합체(콤보)가 이어질수록
// 파티클 · 충격파 · 화면 흔들림 · 플래시가 점점 더 커지고 많아집니다.

import { FRUITS } from "./fruits.js";

const Events = Matter.Events;

// 파티클 색 (fruits.js 순서와 같음)
const FRUIT_COLORS = [
    "#E8173A", "#F5495C", "#9B4DCA", "#FFAA2B", "#FF7F1E", "#E3342F",
    "#E6D84E", "#FFB3B8", "#F7D038", "#9BDB6A", "#2E9E3E",
];

const COMBO_WINDOW = 1000; // 1초 안에 또 합체하면 콤보

// 콤보 단계별 집중선 색 (x2, x3, x4 ... 순서, 끝까지 가면 마지막 색 유지)
const COMBO_COLORS = [
    "#FFE14D", // x2 노랑
    "#FF9F1C", // x3 주황
    "#FF4D4D", // x4 빨강
    "#FF3DB8", // x5 핑크
    "#A64DFF", // x6 보라
    "#3DA9FF", // x7 파랑
    "#3DFFD0", // x8+ 민트
];

const fx = {
    particles: [],
    rings: [],
    texts: [],
    lines: [],   // 위로 올라가는 집중선
    rush: { time: 0, maxTime: 1, combo: 0, color: "#fff" },
    trauma: 0,   // 흔들림 세기 (0~1)
    flash: 0,
    punch: 0,    // 화면 줌 펀치
    combo: 0,
    lastMerge: 0,
};

let engineRef = null;
let renderRef = null;
let slowTimer = null;

export function initEffects(engine, render) {
    engineRef = engine;
    renderRef = render;
    let last = performance.now();

    Events.on(render, "afterRender", () => {
        const now = performance.now();
        const dt = Math.min(50, now - last);
        last = now;
        draw(render.context, dt);
    });
}

// 흔들림만 따로 주고 싶을 때 (예: 게임 오버)
export function addShake(amount) {
    fx.trauma = Math.min(1, fx.trauma + amount);
}

// level: 새로 만들어진 과일 index, pos: 합체 위치
export function playMergeEffect(level, pos) {
    const now = performance.now();
    fx.combo = now - fx.lastMerge < COMBO_WINDOW ? fx.combo + 1 : 1;
    fx.lastMerge = now;

    const combo = fx.combo;
    const radius = FRUITS[level].radius;
    const color = FRUIT_COLORS[level];
    const prevColor = FRUIT_COLORS[level - 1] || color;
    const comboBoost = 1 + (combo - 1) * 0.35;           // 콤보마다 35%씩 세짐
    const levelT = level / (FRUITS.length - 1);           // 0.1 ~ 1

    // 1) 파티클: 단계·콤보가 높을수록 많이, 빠르게, 크게
    const count = Math.min(320, Math.round((10 + level * 9) * comboBoost));
    const colors = [color, prevColor, "#ffffff", "#FFE27A"];
    for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = (1.5 + Math.random() * 4) * (1 + level * 0.28) * Math.sqrt(comboBoost);
        const life = 450 + level * 90 + Math.random() * 300;
        fx.particles.push({
            x: pos.x + Math.cos(angle) * radius * 0.5,
            y: pos.y + Math.sin(angle) * radius * 0.5,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - level * 0.15,
            size: 1.5 + Math.random() * (2.5 + level * 1.1) * Math.sqrt(comboBoost),
            color: colors[(Math.random() * colors.length) | 0],
            life,
            maxLife: life,
            square: level >= 5 && Math.random() < 0.35,   // 큰 과일부터 색종이 조각 추가
            rot: Math.random() * Math.PI,
            vr: (Math.random() - 0.5) * 0.3,
        });
    }

    // 2) 충격파 링: 단계가 오를수록 링 개수·크기 증가
    const ringCount = 1 + Math.floor(level / 3) + (combo >= 3 ? 1 : 0);
    for (let i = 0; i < ringCount; i++) {
        const life = 380 + level * 45;
        fx.rings.push({
            x: pos.x,
            y: pos.y,
            maxR: radius * (1.5 + level * 0.18 + i * 0.5) * comboBoost,
            width: 3 + level * 0.9,
            color: i % 2 ? "#ffffff" : color,
            delay: i * 80,
            life,
            maxLife: life,
        });
    }

    // 3) 화면 흔들림
    addShake(0.1 + levelT * 0.55 + (combo - 1) * 0.09);

    // 4) 큰 과일 or 3콤보 이상: 화면 플래시 + 줌 펀치
    if (level >= 5 || combo >= 3) {
        fx.flash = Math.min(0.75, fx.flash + 0.08 + Math.max(0, level - 5) * 0.09 + Math.max(0, combo - 2) * 0.04);
        fx.punch = Math.min(0.06, fx.punch + 0.006 * level * Math.sqrt(comboBoost));
    }

    // 5) 복숭아 이상: 짧은 슬로모션
    if (level >= 7 && engineRef) {
        engineRef.timing.timeScale = 0.25;
        clearTimeout(slowTimer);
        slowTimer = setTimeout(() => (engineRef.timing.timeScale = 1), 60 + (level - 7) * 70);
    }

    // 6) 콤보 집중선: 콤보가 오를수록 색이 바뀌고, 선이 더 많고 빠르고 굵게
    if (combo >= 2) {
        const rush = fx.rush;
        rush.combo = combo;
        rush.color = COMBO_COLORS[Math.min(combo - 2, COMBO_COLORS.length - 1)];
        rush.maxTime = Math.min(2000, 700 + combo * 180);
        rush.time = rush.maxTime;
        // 콤보가 터지는 순간 한 번에 몰아서 뿌리기
        for (let i = 0; i < 12 + combo * 8; i++) spawnLine(true);
    }

    if (level === FRUITS.length - 1) {
        fx.texts.push({
            x: 310, y: 400,
            text: "WATERMELON!",
            size: 64,
            color: "#2E9E3E",
            life: 1800, maxLife: 1800,
        });
    }
}

// 집중선 하나 만들기 (화면 양옆에 몰리게 해서 가운데 플레이 화면은 덜 가림)
function spawnLine(burst) {
    const W = renderRef.canvas.width;
    const H = renderRef.canvas.height;
    const combo = fx.rush.combo;
    const side = Math.random() < 0.5;
    const edge = Math.pow(Math.random(), 1.8) * W * 0.42;
    const len = 80 + Math.random() * 140 + combo * 25;
    fx.lines.push({
        x: side ? edge : W - edge,
        // 터지는 순간엔 화면 전체에 깔고, 이후엔 아래에서 올라옴
        y: burst ? Math.random() * (H + len) : H + len,
        len,
        speed: 16 + Math.random() * 14 + combo * 3.5,
        width: 1 + Math.random() * (1.5 + combo * 0.6),
        color: Math.random() < 0.25 ? "#ffffff" : fx.rush.color,
        alpha: 0.35 + Math.random() * 0.45,
    });
}

function drawComboRush(ctx, dt, k) {
    const rush = fx.rush;
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;

    if (rush.time > 0) {
        rush.time -= dt;
        const t = Math.max(0, rush.time / rush.maxTime);
        // 콤보가 높을수록 프레임당 생성량 증가, 끝날수록 점점 줄어듦
        let spawn = (0.8 + rush.combo * 0.9) * t * k;
        while (spawn > 0) {
            if (Math.random() < spawn) spawnLine(false);
            spawn -= 1;
        }

        // 양옆 테두리에 콤보 색 글로우
        const glowW = W * (0.12 + Math.min(rush.combo, 8) * 0.02);
        ctx.save();
        ctx.globalAlpha = 0.5 * t;
        for (const left of [true, false]) {
            const g = ctx.createLinearGradient(left ? 0 : W, 0, left ? glowW : W - glowW, 0);
            g.addColorStop(0, rush.color);
            g.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = g;
            ctx.fillRect(left ? 0 : W - glowW, 0, glowW, H);
        }
        ctx.restore();
    }

    // 선 그리기: 머리(위쪽)는 진하고 꼬리(아래쪽)는 투명하게
    const fade = rush.time > 0 ? 1 : 0.85;
    fx.lines = fx.lines.filter((l) => {
        l.y -= l.speed * k;
        if (rush.time <= 0) l.alpha *= Math.pow(fade, k);
        if (l.y + l.len < 0 || l.alpha < 0.02) return false;
        const g = ctx.createLinearGradient(0, l.y, 0, l.y + l.len);
        g.addColorStop(0, l.color);
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.save();
        ctx.globalAlpha = l.alpha;
        ctx.strokeStyle = g;
        ctx.lineWidth = l.width;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(l.x, l.y);
        ctx.lineTo(l.x, l.y + l.len);
        ctx.stroke();
        ctx.restore();
        return true;
    });
}

function draw(ctx, dt) {
    const k = dt / 16.67;

    drawComboRush(ctx, dt, k);

    // 충격파 링
    fx.rings = fx.rings.filter((r) => {
        if (r.delay > 0) { r.delay -= dt; return true; }
        r.life -= dt;
        if (r.life <= 0) return false;
        const t = 1 - r.life / r.maxLife;
        const ease = 1 - Math.pow(1 - t, 3);
        ctx.save();
        ctx.globalAlpha = 1 - t;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = r.width * (1 - t) + 1;
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.maxR * ease, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        return true;
    });

    // 파티클
    fx.particles = fx.particles.filter((p) => {
        p.life -= dt;
        if (p.life <= 0) return false;
        p.vx *= Math.pow(0.97, k);
        p.vy = p.vy * Math.pow(0.97, k) + 0.18 * k;
        p.x += p.vx * k;
        p.y += p.vy * k;
        p.rot += p.vr * k;
        const t = p.life / p.maxLife;
        const s = p.size * (0.4 + 0.6 * t);
        ctx.save();
        ctx.globalAlpha = Math.min(1, t * 1.5);
        ctx.fillStyle = p.color;
        if (p.square) {
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.fillRect(-s, -s * 0.5, s * 2, s);
        } else {
            ctx.beginPath();
            ctx.arc(p.x, p.y, s, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
        return true;
    });

    // 텍스트 (처음에 크게 튀어나왔다가 줄어듦)
    fx.texts = fx.texts.filter((t) => {
        t.life -= dt;
        if (t.life <= 0) return false;
        t.y -= 0.3 * k;
        const age = 1 - t.life / t.maxLife;
        const scale = 1 + Math.max(0, 0.6 - age * 4);
        ctx.save();
        ctx.globalAlpha = Math.min(1, (t.life / t.maxLife) * 2.5);
        ctx.translate(t.x, t.y);
        ctx.scale(scale, scale);
        ctx.font = `900 ${t.size}px "Malgun Gothic", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineWidth = Math.max(3, t.size / 7);
        ctx.strokeStyle = "#ffffff";
        ctx.strokeText(t.text, 0, 0);
        ctx.fillStyle = t.color;
        ctx.fillText(t.text, 0, 0);
        ctx.restore();
        return true;
    });

    // 플래시
    if (fx.flash > 0.01) {
        ctx.save();
        ctx.globalAlpha = fx.flash;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        ctx.restore();
        fx.flash *= Math.pow(0.85, k);
    } else {
        fx.flash = 0;
    }

    // 흔들림: trauma² 방식이라 작은 합체는 살짝, 큰 합체는 확 흔들림
    const shake = fx.trauma * fx.trauma;
    const dx = 30 * shake * (Math.random() * 2 - 1);
    const dy = 30 * shake * (Math.random() * 2 - 1);
    const rot = 2.5 * shake * (Math.random() * 2 - 1);
    renderRef.canvas.style.transform =
        shake > 0.0005 || fx.punch > 0.0005
            ? `translate(${dx}px, ${dy}px) rotate(${rot}deg) scale(${1 + fx.punch})`
            : "";
    fx.trauma = Math.max(0, fx.trauma - 1.3 * (dt / 1000));
    fx.punch *= Math.pow(0.88, k);
}
