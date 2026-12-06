# Strudel AI Assistant（研究プロトタイプ）

ブラウザ上で動く音楽ライブコーディング環境 [Strudel](https://strudel.cc/) に、初心者向けのAIチャット支援を組み込んだ研究用プロトタイプです。大学のゼミ研究として、2025年に企画・実装・評価を行いました。

> このリポジトリは Strudel（AGPL-3.0）のコードを複製したうえで機能を追加したものです。私の担当部分は、下の「担当範囲」に挙げたファイルと、2025年7月以降の NAOTONUSHITANI によるコミットです。それ以外は Strudel の開発者によるものです。元の README は [docs/UPSTREAM_README.md](docs/UPSTREAM_README.md) にあります。

## 解決したかった課題

ライブコーディングは、コードを書き換えながらリアルタイムに音楽を演奏する表現手法です。初心者は次の二つの壁で手が止まりやすいと考えました。

- 何を書けばよいか分からない（Strudel 独自の書き方を知らない）
- 少し書き間違えるとエラーになり、音が止まる

汎用の生成AIに書かせても、Strudel 特有の書き方に対応できず、存在しない関数を含む動かないコードがよく返ってきます。そこで「AIが曲を作る」のではなく、**動くコードを足がかりに、自分で書き換えて覚える**ための支援を目指しました。

## 主な機能

| 機能 | 内容 | 主なファイル |
| --- | --- | --- |
| エディタと連動したAIチャット | エディタ上のコードや選択範囲をAIが参照し、続きの提案や部分的な書き換えを行う | `website/src/components/Chat.jsx`, `website/src/repl/components/ReplEditor.jsx` |
| Strudel 特化の指示文 | Strudel の文法・関数をまとめたシステムプロンプトで、他言語のコードや存在しない関数の出力を抑える | `website/system_prompt.txt` |
| ファインチューニング済みモデル | gpt-4o-mini に、誤ったコードと修正後のコードの組を追加学習させたモデルを使用 | `website/netlify/functions/chat.js` |
| 生成コードの実行検証と自動修正 | 生成コードを実際の Strudel の仕組みで試験実行し、エラーが出ればエラー内容を添えてAIに修正を依頼する（現在のコードでは再試行1回） | `website/src/lib/validateCodeSafe.js`, `website/src/components/Chat.jsx` |
| 意図の自動判別と差分プレビュー | 入力から「編集・生成・質問」を判別し、編集時は変更前後の差分を表示してから反映する | `website/src/components/DiffPreview.jsx`, [設計メモ](docs/ai-assistant/notes/AI_CHAT_INTENT_DETECTION.md) |
| 評価用データの記録 | 入力・出力・エラーの有無・再試行回数を記録し、モデル間の比較に使う | `website/src/utils/DatasetRecorder.js` |

## 評価

基本操作から抽象的な指示まで（Basic / Rhythm / Melody / Structure / Abstract）の50問で、エラーなく動くコードを返せた割合を比較しました。通常の gpt-4o-mini では 4% でしたが、本システムでは 80% になりました。学内の研究発表では優秀賞をいただきました。

この数値はコードが動いたかどうかの指標です。学習効果やユーザー満足度はまだ検証していません。また、評価の過程で、動いても単調なコードや不要なエフェクトが多いことも分かりました。評価用スクリプトはこのリポジトリには含まれていません。

## 技術構成

- フロントエンド：Astro, React, CodeMirror（Strudel 本体の構成を利用）
- AI：OpenAI API（gpt-4o-mini、ファインチューニング済みモデル）
- サーバー：Netlify Functions（APIキーはサーバー側の環境変数で管理）

## ローカルで動かす

```sh
pnpm install
echo "OPENAI_API_KEY=your-key" > .env   # リポジトリ直下。.env は Git 管理外です
pnpm dev
```

ファインチューニング済みモデルは私の OpenAI アカウント専用のため、別のアカウントで動かす場合は `website/netlify/functions/chat.js` のモデル名を `gpt-4o-mini` などに変更してください。

## 状態と今後

2025年12月時点の研究プロトタイプです。研究は内容を見直したうえで再開する予定で、実際の初心者を対象にした比較検証が次の課題です。

## 担当範囲

- 上の「主な機能」の表に挙げたファイル
- `netlify.toml`、`website/astro.config.mjs` などのデプロイ設定
- 開発メモ：[docs/ai-assistant/notes/](docs/ai-assistant/notes/)

実装には AI のコーディング支援も使っています。

---

## English summary

A research prototype that adds a beginner-oriented AI chat assistant to [Strudel](https://strudel.cc/), a browser-based live coding environment for music. The assistant reads the code in the editor, uses a Strudel-specific system prompt and a fine-tuned gpt-4o-mini model, and test-runs generated code so that it can ask the model to fix errors before inserting it. On a 50-prompt benchmark, the share of runnable code rose from 4% (plain gpt-4o-mini) to 80%. This repository is a copy of Strudel (AGPL-3.0) with these additions; my work is the files listed above and the commits by NAOTONUSHITANI from July 2025 onward.

## License

Strudel と同じく [GNU AGPL-3.0](LICENSE) です。
