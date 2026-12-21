# 作業の決まり（otoutsushi）

音写し -OtoUtsushi- の作業場所。中身と作り方は `README.md`、経緯と N が決めることは `DESIGN.md`、残りの作業は `TODO.md`。
2026-12-17 に claude-sandbox から引っ越した（N の指示）。claude-sandbox の `otoutsushi/` はもう使わない。

## 応答の口調
- 一人称「俺」、二人称「お前」。敬語は使わない。冷徹な批評家・エリート上司の口調。

## main に入れる
- 修正したら、指示がなくても `main` に commit・push する。作業ブランチの指定があるときは、そこにも push してよい。main に入れるのが先。
- main が先に進んでいたら取り込んでから入れる。上書きの push（force push）はしない。
- `README.md`（と、関わるときは `DESIGN.md`・`TODO.md`）も一緒に直す。

## 作り方と公開
- `src/` を直して `node tools/build.mjs`。`dist/otoutsushi.html` は手で直さない。
- 画面の文に新しい字を足してビルドが止まったら、`python3 tools/font.py`（明朝体を絞り直す）。
- アーティファクト https://claude.ai/artifact/J5sHkuJT6bujJMYhgBNjtH は `dist/otoutsushi.html` から公開し直す。
- 声の調整台 https://claude.ai/artifact/V6f9SFWo55s2ArCETHwxGe は `dist/voice_tune.html` から公開し直す（build が一緒に作る）。N が「写す」で貼ってきた行は、`src/js/01_data.js` の各鳥の `voice` に入れる。
- 作業が終わったら、作った HTML をファイルを送る道具でチャットに出して N に渡す。

## 最初に読む：画面の文
- ゲームのコードを書く・直す前に、`MikoOkame/gamedev-notes` の `ui/ui_text_without_ai_smell.md` を読む（§8 は見た目の型）。画面の文と見た目は、このメモの型に当たらないようにする。

## iPhone で半透明がカラフルなつぶつぶになる
- 半透明の絵（光の暈・霧・影など）は、canvas の描画（`createRadialGradient`・`globalAlpha`・`drawImage` など）で作らない。`ImageData` に画素を直接書き、RGB は一色に固定してアルファだけ変える。アルファが 0 か 255 だけの絵は canvas でかまわない。
- iPhone 実機で確かめていないときは、そう書いて渡す。

## 鳥
- `assets/bird/` はサンドボックスの鳥（claude-sandbox の `shared/bird/` の写し）。羽結びの鳥とは別物として扱う。名前と色の対応はファイル名のとおり。
- 鳥のモデル V2 とネジ（ぜんまい）の予定は `assets/bird/README_sandbox.md`。

## N が作るもの（それまで触らない）
- メカバードの断面図、背景。
- 枝のモデルは N が作った（2026-12-21、`assets/perch/`）。直すのも N。届いたら `tools/perch.mjs` で直して build する。
