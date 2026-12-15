/**
 * 카메라 프레이밍 상수 — VoxelScene과 프레이밍 테스트가 같은 값을 공유한다.
 *
 * 테스트가 씬을 만들지 않고도(WebGL 없이) 구도를 검증할 수 있게 분리했다.
 */
import { Vector3 } from 'three';

export const CAMERA_FOV_FOR_TEST = 34;

/**
 * 카메라 거리 배율.
 *
 * 1.0(원래) → 1.18(기지 압축 후 예고 골조 여유) → **1.36**.
 * 1.36으로 올린 근거: 소프트웨어 래스터라이저 + 실제 카메라 투영으로 재보니
 * 로켓 노즈콘 예고 골조 상단이 ndc.y 1.16으로 화면 위로 잘렸고, 수학 무대
 * 식 글자 상단도 0.99로 프레임에 붙어 있었다. 1.36에서 각각 0.97 / 0.83.
 */
export const CAMERA_DISTANCE_FOR_TEST = 1.36;

export const CAMERA_TARGET_FOR_TEST = new Vector3(0, 0.85, 0);
