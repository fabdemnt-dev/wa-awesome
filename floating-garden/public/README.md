# 浮遊庭園 オンライン公開版（production profile）

`floating-garden/public/` は、本番プロジェクト **wa-awesome** への接続設定で組み立てた公開用画面一式です。
ステージング専用の `floating-garden/play/`（統合準備版）とは別物で、そちらの検証コードは本番プロジェクトへの接続を明示的に禁止しています。本番プロファイルの検証コードはこちら（`play/config.js`）にあり、プロジェクト・配信元・公開回（epochId）・Web アプリ識別子・App Check キーをすべて固定値で照合します。

## 構成

- `play/`（9件）：入口ページと接続まわり。`limited-trial/play/` の本番接続版を土台に、公開版の文言へ差し替えたもの。
- `online/`（8件）：対戦画面本体。2人（+NPC）・3人・3人+NPC・4人モードに対応（3・4人モードは `runtime-modes.js` で有効化）。

## 有効化の分離（重要）

この一式を配信しても、それだけでは受付は開きません。有効化は次の3層がすべてそろったときだけ成立します。

1. ソース側ポリシー（`play/public-policy.js` の `enabled`）：このツリーでは `true`（公開用ソースとして用意済み）。
2. 実行時フラグ（`play/trialruntime.js` の `enabled`）：**このブランチでは `false` のまま**。公開手順の中で、別途承認を得て `true` へ変更する。
3. サーバー側（本番 `floatingGardenPublic/config` の `state` と Firestore Rules のリリース切替）：公開手順書（②取りまとめ）どおり、画面切替後に実施する。

## 公開手順への組み込み

- 入口（`floating-garden/index.html`）からの導線切替は公開手順側の作業であり、このツリーには含めない。
- 公開後の最小確認（通常入口から1部屋だけ参加・一手の同期確認）は、別途承認を得て実施する。
