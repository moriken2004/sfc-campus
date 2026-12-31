# SFC 3D

慶應義塾大学 湘南藤沢キャンパス（SFC）の構内を歩ける 3D の地図。ブラウザで開くだけで動く。

**https://moriken2004.github.io/sfc-campus/**

個人が作った非公式のもので、慶應義塾とは関係がない。爆発や崩壊などの演出は架空のもの。バス会社と店の名前、車の型の名は、架空の名前に替えてある。

![池の南から見た構内](og.jpg)

**紹介映像（46 秒・音が出る）**

[![紹介映像を見る](img/cm.jpg)](https://moriken2004.github.io/sfc-campus/cm.mp4)

| | |
|---|---|
| ![崩れる建物](img/1.jpg) | ![光線](img/2.jpg) |
| ![雪の日](img/3.jpg) | ![夜](img/4.jpg) |

- 24 組の建物、道と植え込み、まわりの林、周りの街と富士山までの遠景
- 季節（春・夏・秋・冬・雪）、天気（晴れ・くもり・雨・霧）、時刻を切り替えられる
- 始めに読みこむ大きさは 65 MB ほど。WebGL 2 の動くブラウザが要る。スマートフォンでは、画質を下げて動かす

## 操作

| 操作 | はたらき |
|---|---|
| W A S D | 移動（Shift で走る、Space で跳ぶ） |
| マウス | 画面を押すと見回せる。Esc ではなす |
| V | 自分の後ろから見る・自分の目で見る |
| F | 飛ぶ・歩く（飛んでいるときは Space で上、C で下） |
| 左上の板 | 季節・天気・時刻 |
| 演出 | 爆発・砲弾・光線・隕石・崩壊・地震・火災から選んで、狙った所をクリック（ドラッグで見回す）。T でもう一度、R でもとに戻る |
| 右の板 | 時間の速さ、もう一度、もとに戻す、音、録画 |

スマートフォンでは、左下の丸で動き、画面をなぞって見回す。右下に「視点」「飛ぶ」「跳ぶ」のボタンがある。季節・天気・時刻は、左上の表示をたたくと開く。演出は、選んでから狙う所をたたく。

## 3D のファイル

CG や映像、ゲームに使える形で、構内の 3D モデルを [Releases](https://github.com/moriken2004/sfc-campus/releases/tag/3d-v6) に置いてある。

| ファイル | 中身 |
|---|---|
| [`SFC_campus_blender.zip`](https://github.com/moriken2004/sfc-campus/releases/download/3d-v6/SFC_campus_blender.zip)（約 1120 MB） | Blender 5.1 のファイルと絵。建物・室内・道・木と草。夏の昼・夕方・日没後・夜 |
| [`SFC_campus_seasons.zip`](https://github.com/moriken2004/sfc-campus/releases/download/3d-v6/SFC_campus_seasons.zip)（約 1460 MB） | 秋・冬・雪・雨の版。時刻も選べる。上の zip を展開したフォルダに入れて使う |
| [`SFC_campus_gltf.zip`](https://github.com/moriken2004/sfc-campus/releases/download/3d-v6/SFC_campus_gltf.zip)（約 65 MB） | glTF（.glb）。建物と地面、室内、当たり判定用 |

どれも [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja) で使える。「SFC 3D（moriken2004）https://github.com/moriken2004/sfc-campus　CC BY 4.0」と書けば、直して使うのも商用も自由。元にした地図の出典も、zip の中の NOTICE.md から添える。

## 手元で動かす

```bash
git clone https://github.com/moriken2004/sfc-campus.git
cd sfc-campus
python3 -m http.server 8000
```

http://localhost:8000 を開く。ファイルを直接開いても動かない。

## 中身

| 場所 | 中身 |
|---|---|
| `index.html`・`src/` | 画面とプログラム |
| `data/` | 形・絵・光の地図・当たり判定（圧縮ずみ） |
| `lib/` | three.js と Rapier |

形は、国や県の測量データと写真をもとに Blender で組み立て、光を先に計算してから軽くした。もとの写真や、測量のデータそのものは入れていない。

## 出典と権利

[NOTICE.md](NOTICE.md) にまとめた。
