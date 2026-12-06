// website/src/pages/api/chat/index.js
import { promises as fs } from 'fs';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

export async function POST({ request }) {
  try {
    // Check if request is from automated data collection
    const bodyText = await request.text();
    const isDataCollection = bodyText && JSON.parse(bodyText).isDataCollection === true;
    
    // Use simpler prompt for data collection, detailed prompt for normal use
    const promptPath = isDataCollection 
      ? path.join(process.cwd(), 'system_prompt_simple.txt')
      : path.join(process.cwd(), 'system_prompt.txt');
    const systemPrompt = await fs.readFile(promptPath, 'utf-8');

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error('サーバー側でAPIキーが設定されていません。');
    }

    if (!bodyText) return new Response(JSON.stringify({ error: 'No body provided' }), { status: 400 });

    let parsed;
    try {
      parsed = JSON.parse(bodyText);
    } catch (e) {
      return new Response(JSON.stringify({ error: 'Invalid JSON' }), { status: 400 });
    }

    const { messages } = parsed;
    if (!messages || !Array.isArray(messages)) {
      return new Response(JSON.stringify({ error: 'Invalid messages format' }), { status: 400 });
    }

    const enforcementPrompt = [
      '【絶対厳守】コード出力形式の必須ルール',
      '',
      '音楽生成・コード生成に関する質問には、必ず以下の形式で回答してください：',
      '',
      '1. 簡潔な説明（1-2行）',
      '2. コードブロック（```strudel または ```js で囲む）',
      '3. 必要に応じて補足説明',
      '',
      '【禁止事項】',
      '- コードブロックなしで直接コードを出力すること',
      '- 説明のみでコードを含まない回答',
      '- Pythonなど他言語のコード',
      '',
      '【出力例】',
      'シンプルなキックパターンです：',
      '',
      '```strudel',
      's("bd").every(1)',
      '```',
      '',
      'このパターンは4つ打ちのキックを鳴らします。',
      '',
      '========================================',
      '',
      '以下のルールを厳密に上書き指示として適用してください。',
      '',
      '【最優先】エラーゼロ保証プロセス',
      'コードを生成する際は、以下のステップを必ず実行してください:',
      '',
      'STEP 1: 生成前の内部チェック',
      '- 使用する関数が全てドキュメントに記載されているか確認',
      '- note()とs()の使い分けが正しいか確認',
      '- .bank()をnote()と組み合わせていないか確認',
      '- 和音記号でmaj表記を使っていないか確認（CM7が正しい、Cmajor7は不可）',
      '- setcpm()に$:を付けていないか確認',
      '- パターンのステップ数が8または16に揃っているか確認',
      '',
      'STEP 2: 生成後の自己検証',
      '- 構文エラー（カッコ、クォート、カンマ）がないか確認',
      '- 最低1つのs()またはnote()が含まれているか確認',
      '- 使用したサンプル名・バンク名が全て実在するか確認',
      '',
      'STEP 3: 出力形式の厳守',
      '1) あなたの出力は必ずStrudel（JavaScriptベース）の実行可能なコードのみとし、他の言語（Python等）は一切出力してはいけません。',
      '2) 出力するコードはそのままコピー＆ペーストしてライブで再生可能であり、構文エラーや未定義関数を含まないことを保証してください。',
      '3) ユーザーの意図が不明瞭・曖昧な場合は、コードを生成せずに、確認のための明確な質問を返してください。',
      '4) 出力は必ずコードブロックで囲み、適切な言語タグ（```strudel または ```js）を付けてください。コードブロックなしで直接コードを記述することは絶対に禁止です。',
      '5) 上記のチェックプロセスを経たコードのみを出力してください。検証前のコードは絶対に出力しないでください。',
    ].join('\n');

    const openAIResponse = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: enforcementPrompt },
          { role: 'system', content: systemPrompt },
          ...messages,
        ],
        stream: true,
      }),
    });

    if (!openAIResponse.ok) {
      const errorData = await openAIResponse.json().catch(() => null);
      console.error('OpenAI API Error:', errorData);
      throw new Error(`OpenAI API returned an error: ${errorData?.error?.message || openAIResponse.statusText}`);
    }

    const stream = new ReadableStream({
      async start(controller) {
        const reader = openAIResponse.body.getReader();
        const decoder = new TextDecoder('utf-8');
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            const chunk = decoder.decode(value, { stream: true });
            const lines = chunk.split('\n').filter(line => line.trim() !== '');
            for (const line of lines) {
              if (line === 'data: [DONE]') {
                controller.close();
                return;
              }
              if (line.startsWith('data: ')) {
                const jsonStr = line.substring(6);
                try {
                  const parsed = JSON.parse(jsonStr);
                  const content = parsed.choices[0]?.delta?.content;
                  if (content) controller.enqueue(new TextEncoder().encode(content));
                } catch (e) {
                  console.error('Error parsing stream chunk:', e);
                }
              }
            }
          }
        } catch (error) {
          console.error('Stream reading error:', error);
          controller.error(error);
        } finally {
          reader.releaseLock();
          controller.close();
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
    });

  } catch (error) {
    console.error('[API CRITICAL ERROR]', error.message);
    return new Response(JSON.stringify({ error: 'サーバーで重大なエラーが発生しました。', details: { message: error.message } }), { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
  }
}
