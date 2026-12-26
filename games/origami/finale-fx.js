/**
 * games/origami/finale-fx.js
 * 완성 화면 도안별 살아있는 3D 놀이 시각 연출 (무에셋 Canvas 2D 절차 합성)
 * - float (종이배): 파스텔 수면 크로스페이드 + 동심원 파동 링 + 잔물결 하이라이트
 * - fly   (비행기): 부드러운 선회 기류 리본(Slipstream) + 구름 입자
 * - flap  (종이학): 날갯짓 궤적 금빛 한지 반짝임 입자
 * - pour  (종이컵): 맑은 물방울 포물선 낙하 + 입구 수면 물보라 링
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.OrigamiFinaleFX = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * 종이 본체 렌더 직전에 그리는 배경 무대 변환 (예: 종이배 수면 배경)
   */
  function drawBackdrop(ctx, w, h, actionId, phase, reducedMotion) {
    if (!actionId || phase <= 0) return;
    const env = reducedMotion ? 0.85 : Math.min(1, phase * 2.2) * Math.min(1, Math.max(0, (3.6 - phase) * 1.8));
    if (env <= 0.01) return;

    ctx.save();
    if (actionId === 'float') {
      // 따뜻한 작업대 → 잔잔한 파스텔 호수 수면으로 부드러운 크로스페이드
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.52, w * 0.06, w * 0.5, h * 0.5, w * 0.72);
      grad.addColorStop(0, 'rgba(182, 229, 240, ' + (0.78 * env).toFixed(3) + ')');
      grad.addColorStop(0.6, 'rgba(130, 202, 222, ' + (0.74 * env).toFixed(3) + ')');
      grad.addColorStop(1, 'rgba(96, 174, 198, ' + (0.72 * env).toFixed(3) + ')');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // 배 중심에서 퍼져 나가는 동심원 타원 파동 링 4개
      const cx = w * 0.5;
      const cy = h * 0.56;
      for (let i = 0; i < 4; i++) {
        const ringT = ((reducedMotion ? 0.35 : phase * 0.45) + i * 0.25) % 1;
        const rx = w * (0.14 + ringT * 0.34);
        const ry = rx * 0.42;
        const alpha = (1 - ringT) * 0.52 * env;
        ctx.strokeStyle = 'rgba(255, 255, 255, ' + alpha.toFixed(3) + ')';
        ctx.lineWidth = 2.2 * (1 - ringT * 0.5);
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (actionId === 'fly') {
      // 맑은 하늘빛 배경 전환
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, 'rgba(170, 218, 246, ' + (0.65 * env).toFixed(3) + ')');
      sky.addColorStop(1, 'rgba(238, 247, 252, ' + (0.55 * env).toFixed(3) + ')');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  /**
   * 3D 종이 모델 렌더 직후 위에 겹치는 전경 파티클/기류/물방울 이펙트
   */
  function drawForeground(ctx, w, h, actionId, phase, reducedMotion) {
    if (!actionId || phase <= 0) return;
    const env = reducedMotion ? 0.8 : Math.min(1, phase * 2.4) * Math.min(1, Math.max(0, (3.6 - phase) * 1.8));
    if (env <= 0.01) return;

    ctx.save();

    if (actionId === 'fly') {
      // 유선형 기류 리본(Slipstream) 5줄
      ctx.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        const t = ((reducedMotion ? 0.4 : phase * 1.15) + i * 0.21) % 1;
        const startX = w * (0.85 - t * 0.95);
        const baseY = h * (0.24 + i * 0.13);
        const len = w * (0.14 + (i % 2) * 0.08);
        const wave = Math.sin(phase * 6 + i * 1.3) * 6;
        const alpha = Math.sin(Math.PI * t) * 0.72 * env;

        ctx.strokeStyle = 'rgba(255, 255, 255, ' + alpha.toFixed(3) + ')';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(startX, baseY);
        ctx.quadraticCurveTo(startX + len * 0.5, baseY + wave, startX + len, baseY);
        ctx.stroke();
      }
    } else if (actionId === 'float') {
      // 수면 반짝임 잔물결 선
      ctx.strokeStyle = 'rgba(255, 255, 255, ' + (0.48 * env).toFixed(3) + ')';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const sx = w * (0.14 + ((i * 0.17 + (reducedMotion ? 0 : phase * 0.06)) % 0.72));
        const sy = h * (0.64 + (i % 3) * 0.08);
        const sw = 18 + (i % 3) * 10;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(sx + sw * 0.5, sy - 3, sx + sw, sy);
        ctx.stroke();
      }
    } else if (actionId === 'flap') {
      // 종이학 날갯짓 금빛 한지 반짝임 입자 18개
      const cx = w * 0.5;
      const cy = h * 0.48;
      for (let i = 0; i < 18; i++) {
        const ang = (i / 18) * Math.PI * 2 + (reducedMotion ? 0 : phase * 0.65);
        const drift = ((reducedMotion ? 0.5 : phase * 0.7) + (i % 5) * 0.19) % 1;
        const rad = w * (0.14 + drift * 0.28);
        const x = cx + Math.cos(ang) * rad;
        const y = cy + Math.sin(ang) * rad * 0.75 - drift * 22;
        const alpha = Math.sin(Math.PI * drift) * 0.85 * env;
        const r = 2.2 + (i % 3) * 1.1;

        ctx.fillStyle = i % 2 === 0
          ? 'rgba(255, 232, 148, ' + alpha.toFixed(3) + ')'
          : 'rgba(255, 255, 255, ' + alpha.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (actionId === 'pour') {
      // 맑은 물방울 포물선 낙하 + 컵 입구 물보라
      const cx = w * 0.5;
      const rimY = h * 0.44;
      for (let i = 0; i < 6; i++) {
        const dropT = ((reducedMotion ? 0.45 : phase * 1.35) + i * 0.165) % 1;
        const x = cx + Math.sin(i * 2.1) * 18 * (1 - dropT);
        const y = h * 0.10 + (rimY - h * 0.10) * (dropT * dropT);
        const alpha = (1 - Math.abs(dropT - 0.5) * 1.4) * 0.88 * env;
        ctx.fillStyle = 'rgba(116, 198, 240, ' + Math.max(0, alpha).toFixed(3) + ')';
        ctx.beginPath();
        ctx.ellipse(x, y, 4.2, 6.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // 입구 수면 물보라 링
      const spT = (reducedMotion ? 0.4 : phase * 1.6) % 1;
      ctx.strokeStyle = 'rgba(126, 206, 244, ' + ((1 - spT) * 0.72 * env).toFixed(3) + ')';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.ellipse(cx, rimY, 10 + spT * 34, 4 + spT * 12, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  return {
    drawBackdrop: drawBackdrop,
    drawForeground: drawForeground
  };
});