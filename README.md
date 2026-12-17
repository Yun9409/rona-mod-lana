# rona-mod-lana (`Lana` 이미지 스튜디오 독립 OTA 모듈)

RONA AI의 `lana` 슬롯 오버라이드 독립 모듈입니다. 내장 SD(OpenCL/Vulkan) 네이티브 엔진과 `rona_vault/sd_models/` 비공개 모델 보관함은 본체에 고정되며, 3탭 스튜디오 UI·프리셋·LoRA·모델 피커·리본·소요 시간 표시는 오직 `window.rona.images` · `window.rona.models` · `window.rona.gallery` 브릿지로 동작합니다.

- **Slot / Mode:** `"mode": "slot-override"`, `"slot": "lana"`
- **Build `.zip`:** `npm install && npm run build:zip` → `release/rona-mod-lana-v1.0.0.zip`
