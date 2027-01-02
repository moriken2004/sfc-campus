# 出典と権利

個人が作った非公式のもので、慶應義塾とは関係がない。演出は架空。校名・館名は場所の名前として使っている。

## 地図と測量

- 国土地理院 [地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)（全国最新写真・年度別空中写真・簡易空中写真・標高タイル）を加工して作成
- [神奈川県 令和3年度 3次元点群データ](https://www.geospatial.jp/ckan/dataset/kanagawa-2021-pointcloud)（CC BY）を加工して作成　データ提供：（神奈川県環境農政局緑政部森林再生課）
- [林野庁・神奈川県「神奈川県・DEM/微地形表現図/DSM/DCHM/林相識別図/樹種ポリゴン（林野庁加工）」](https://www.geospatial.jp/ckan/dataset/rinya-kanagawa-maptiles2)を加工して作成
- 出典：[国土交通省 PLATEAU](https://www.mlit.go.jp/plateau/) 藤沢市 3D 都市モデル（2025 年度版）を加工して作成
- © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)。`data/far.json`・`data/far.bin.gz`・`data/far_fa.webp`・`data/far_fb.webp` は、OpenStreetMap をもとに作ったデータで、[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) で配る
- 位置と高さを確かめるのに、[SFC Pointcloud 2020](https://sfc.sfc.keio.ac.jp/) を見た（Drone Scan: Keiji Takeda Laboratory / Ground Scan: Hiroya Tanaka Laboratory / Point Processing: Takumi Moriya）。点そのものは入っていない

## 絵と素材

- [ambientCG](https://ambientcg.com/)（CC0）: コンクリート、砂利、葉、落ち葉
- [Poly Haven](https://polyhaven.com/)（CC0）: 樹皮、落ち葉と枯れ草、地面、空
- Freesound（CC0）: [553863（bruno.auzet）](https://freesound.org/people/bruno.auzet/sounds/553863/)、[342932（ryansitz）](https://freesound.org/people/ryansitz/sounds/342932/)、[265582（aglinder）](https://freesound.org/people/aglinder/sounds/265582/)、[861370（ChristopherJngs）](https://freesound.org/people/ChristopherJngs/sounds/861370/)、[533870（MarStan）](https://freesound.org/people/MarStan/sounds/533870/): 水の中の足音
- [Blender Studio](https://www.blender.org/download/demo-files/) Human Base Meshes（CC0、作: Dan Ulrich）: 人の体の土台
- 人の動き: The data used in this project was obtained from [mocap.cs.cmu.edu](http://mocap.cs.cmu.edu/). The database was created with funding from NSF EIA-0196217.

看板・札・構内の地図・時刻表の絵は、このために描いたもの。時刻は架空。

## プログラム

- [three.js](https://threejs.org/) — MIT License（`lib/THREE_LICENSE`）
- [Rapier](https://rapier.rs/) — Apache License 2.0（`lib/rapier/LICENSE`）
- 乱数の式（`src/uber.js`・`src/far.js`・`src/veg.js`・`src/avatar/body.js`・`src/fx/room.js`・`src/fx/sparks.js`・`src/fx/shock.js`） — Hash without Sine, MIT License

  > Copyright (c)2014 David Hoskins.
  >
  > Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
  >
  > The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
  >
  > THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
