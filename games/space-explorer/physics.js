// 태양계 3D 탐험대 — 크기·중력 계산
// DOM/THREE에 의존하지 않는 순수 함수.

import { findBody } from "./data.js";

/** 한글 받침 유무에 따라 조사를 고른다. particle("달", "이", "가") → "달이" */
export function particle(word, withFinal, withoutFinal) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  const hasFinal = code >= 0 && code < 11172 && code % 28 !== 0;
  return `${word}${hasFinal ? withFinal : withoutFinal}`;
}

function rounded(value) {
  if (value >= 10000) return `${(Math.round(value / 10000)).toLocaleString("ko-KR")}만 `;
  if (value >= 1000) return (Math.round(value / 100) * 100).toLocaleString("ko-KR");
  if (value >= 100) return Math.round(value).toLocaleString("ko-KR");
  if (value >= 10) return String(Math.round(value));
  return String(Math.round(value * 10) / 10);
}

/** 지구에서 kg인 사람이 그 천체에서 느끼는 무게. */
export function weightOn(bodyId, kilograms) {
  return rounded(kilograms * findBody(bodyId).gravity);
}

/** 두 천체의 크기를 비교하는 문장. */
export function compareSizes(idA, idB) {
  const [big, small] = [findBody(idA), findBody(idB)].sort((a, b) => b.radiusKm - a.radiusKm);
  const width = big.radiusKm / small.radiusKm;
  const volume = width ** 3;
  if (width < 1.05) {
    return {
      headline: `${particle(big.name, "과", "와")} ${particle(small.name, "은", "는")} 크기가 거의 같아요`,
      detail: `지름이 ${rounded((width - 1) * 100)}%밖에 차이 나지 않아요.`,
    };
  }
  return {
    headline: `${big.name}의 지름은 ${small.name}의 약 ${rounded(width)}배예요`,
    detail:
      volume >= 2
        ? `${big.name} 속을 채우려면 ${particle(small.name, "이", "가")} 약 ${rounded(volume)}개 필요해요.`
        : `부피는 약 ${rounded(volume)}배예요.`,
  };
}
