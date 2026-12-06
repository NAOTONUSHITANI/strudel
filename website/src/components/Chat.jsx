import React, { useState, useEffect, useRef } from 'react';
import { ChatMessage } from './ChatMessage.jsx';
import validateCodeSafe, { setGlobalRepl } from '../lib/validateCodeSafe';
import { ArrowPathIcon } from '@heroicons/react/20/solid';

const CHAT_HISTORY_KEY = 'strudel-chat-history';
const INITIAL_MESSAGE = { role: 'assistant', content: 'こんにちは！Strudelで何を作りますか？' };
const MIN_WIDTH = 300;
const MIN_HEIGHT = 200;

// インテント検出関数
function detectIntent(userMessage, hasSelection, editorHasContent) {
  const trimmed = userMessage.trim();
  
  // 質問インテント（最優先）
  const questionPatterns = /^(どう|何|なに|なぜ|いつ|誰|どこ|どの|教えて|説明|意味|方法|やり方|使い方|\?|？)/;
  if (questionPatterns.test(trimmed)) {
    return 'question';
  }
  
  // 編集インテント（既存コードの修正）
  const editPatterns = /(変更|変えて|修正|調整|直して|上げて|下げて|強く|弱く|速く|遅く|増やして|減らして|削除|消して|取って|除いて|この|テンポ|BPM|音量|リバーブ|ディレイ|フィルター)/i;
  
  // 選択範囲がある、またはエディタに内容がある場合の編集キーワード
  if ((hasSelection || editorHasContent) && editPatterns.test(trimmed)) {
    return 'edit';
  }
  
  // 生成インテント（新規コード作成）
  const generatePatterns = /(作って|生成|書いて|実装|追加して|加えて|足して|入れて|欲しい|ください|パターン|ビート|メロディ|コード進行|ベース)/i;
  if (generatePatterns.test(trimmed)) {
    return 'generate';
  }
  
  // デフォルトは生成
  return 'generate';
}

export function Chat({ onInsertCode, onInsertCodeInstant, onClose, onReplaceSelection, hasSelection, selectedText, editorRef, onPendingEditChange }) {
  const [messages, setMessages] = useState(() => {
    try {
      const savedHistory = localStorage.getItem(CHAT_HISTORY_KEY);
      if (savedHistory) {
        const parsedHistory = JSON.parse(savedHistory);
        return parsedHistory.length > 0 ? parsedHistory : [INITIAL_MESSAGE];
      }
    } catch (error) {
      console.error('Failed to load chat history:', error);
    }
    return [INITIAL_MESSAGE];
  });

  const [input, setInput] = useState('');
  const [isLoading, setLoading] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const messagesEndRef = useRef(null);
  const [isComposing, setIsComposing] = useState(false);
  const [size, setSize] = useState({ width: 480, height: 600 });
  const abortControllerRef = useRef(null);
  const [openChooserIndex, setOpenChooserIndex] = useState(null);
  const [chooserMode, setChooserMode] = useState('insert');
  const replaceIntentRef = React.useRef(false);
  const assistantIndexRef = React.useRef(null);
  
  // 新しい状態: 編集プレビュー
  const [pendingEdit, setPendingEdit] = useState(null);
  const [detectedIntent, setDetectedIntent] = useState(null);
  const [editHistory, setEditHistory] = useState([]);
  
  useEffect(() => {
    if (editorRef?.current?.repl) {
      setGlobalRepl(editorRef.current.repl);
    }
  }, [editorRef]);
  
  // pendingEditが変更されたときに親コンポーネントに通知
  useEffect(() => {
    if (onPendingEditChange) {
      onPendingEditChange(pendingEdit ? {
        onApply: handleApplyEdit,
        onCancel: handleCancelEdit,
        original: pendingEdit.original,
        modified: pendingEdit.modified
      } : null);
    }
  }, [pendingEdit]);

  function isReplaceIntent(text) {
    if (!text || typeof text !== 'string') return false;
    const re = /(ここを|この範囲|選択範囲|この部分|置き換え|置換|変更して|行\s*\d+|\d+\s*〜\s*\d+)/i;
    return re.test(text);
  }

  async function checkSyntaxThenReplace(code, assistantIndex = null, selectionSystemMessage = null) {
    if (!code || typeof code !== 'string') {
      return;
    }

    const maxRetries = 1;
    const retryDelayMs = 2000;
    let attempt = 0;
    let currentCode = code;

    while (true) {
      const result = await validateCodeSafe(currentCode);
      
      if (result.isValid) {
        try {
          onReplaceSelection?.(currentCode);
        } catch (e) {
          console.error('onReplaceSelection failed:', e);
        }
        setIsRetrying(false);
        return;
      }
      
      attempt += 1;
      
      if (attempt > maxRetries) {
        try {
          onReplaceSelection?.(currentCode);
        } catch (e) {
          console.error('onReplaceSelection failed:', e);
        }
        setIsRetrying(false);
        return;
      }

      const repairPromptLines = [
        '生成されたコードに以下のエラーが発生しました。これを修正したコードのみを返してください。',
        '',
        `エラー: ${result.error}`,
        '',
        '問題のコード:',
        '```strudel',
        currentCode,
        '```',
      ];

      if (selectionSystemMessage) {
        repairPromptLines.unshift(selectionSystemMessage);
      }

      const repairSystemMessage = repairPromptLines.join('\n');
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));

      setIsRetrying(true);

      try {
        const payload = JSON.stringify({ messages: [{ role: 'system', content: repairSystemMessage }] });
        const resp = await fetch(`/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload });
        
        if (!resp.ok) {
          const text = await resp.text();
          let isRateLimit = false;
          
          try {
            const errorData = JSON.parse(text);
            if (errorData.details && errorData.details.message) {
              const detailMsg = errorData.details.message;
              if (detailMsg.includes('Rate limit')) {
                isRateLimit = true;
              }
            }
          } catch (e) {}
          
          if (isRateLimit) {
            setIsRetrying(false);
            try {
              onReplaceSelection?.(currentCode);
            } catch (e) {
              console.error('onReplaceSelection failed:', e);
            }
            return;
          }
          
          throw new Error(`APIエラー: ${resp.status}`);
        }

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let acc = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          acc += chunk;
        }

        const blocks = extractCodeBlocks(acc || '');
        const preferred = blocks.filter(b => ['js', 'javascript', 'strudel'].includes((b.language || '').toLowerCase()));
        
        if (preferred.length >= 1) {
          currentCode = preferred[0].code;
        } else if (blocks.length >= 1) {
          currentCode = blocks[0].code;
        } else {
          currentCode = acc;
        }
        
      } catch (err) {
        setIsRetrying(false);
        
        try {
          onReplaceSelection?.(currentCode);
        } catch (e) {
          console.error('onReplaceSelection failed:', e);
        }
        return;
      }
    }
  }

  useEffect(() => {
    const chatWindow = document.getElementById('chat-window');
    if (!chatWindow) return;

    const onMouseDown = (e, direction) => {
      e.preventDefault();
      const startSize = size;
      const startPos = { x: e.clientX, y: e.clientY };

      const onMouseMove = (moveEvent) => {
        const deltaX = moveEvent.clientX - startPos.x;
        const deltaY = moveEvent.clientY - startPos.y;
        let newWidth = startSize.width;
        let newHeight = startSize.height;

        if (direction.includes('left')) {
          newWidth = startSize.width - deltaX;
        }
        if (direction.includes('top')) {
          newHeight = startSize.height - deltaY;
        }

        setSize({
          width: Math.max(MIN_WIDTH, newWidth),
          height: Math.max(MIN_HEIGHT, newHeight),
        });
      };

      const onMouseUp = () => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    };

    const handles = [
      { element: chatWindow.querySelector('.resize-handle-l'), direction: 'left' },
      { element: chatWindow.querySelector('.resize-handle-t'), direction: 'top' },
      { element: chatWindow.querySelector('.resize-handle-tl'), direction: 'top-left' },
    ];

    const mouseDownListeners = [];

    handles.forEach(({ element, direction }) => {
      if (element) {
        const listener = (e) => onMouseDown(e, direction);
        element.addEventListener('mousedown', listener);
        mouseDownListeners.push({ element, listener });
      }
    });

    return () => {
      mouseDownListeners.forEach(({ element, listener }) => {
        element.removeEventListener('mousedown', listener);
      });
    };
  }, [size]);

  function extractCodeBlocks(text) {
    if (typeof text !== 'string') return [];
    const re = /```(?:\s*([^\n]*))?\n?([\s\S]*?)```/g;
    const blocks = [];
    let m;
    while ((m = re.exec(text)) !== null) {
      const lang = (m[1] || '').trim();
      let code = m[2] ?? '';
      if (code.startsWith('\n')) code = code.slice(1);
      if (code.endsWith('\n')) code = code.slice(0, -1);
      blocks.push({ language: lang || 'text', code, raw: m[0] });
    }
    return blocks;
  }

  // 編集プレビューのハンドラー
  const handleApplyEdit = () => {
    if (!pendingEdit) return;
    
    try {
      // 編集履歴に追加（元のコードを保存）
      setEditHistory((prev) => [...prev, {
        original: pendingEdit.original,
        timestamp: Date.now()
      }]);
      
      // 一時編集はすでに適用済みなので、確定するだけ
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: 'コードを適用しました。'
        }
      ]);
      
      setPendingEdit(null);
      setDetectedIntent(null);
    } catch (error) {
      console.error('Failed to apply edit:', error);
      alert('コードの適用に失敗しました: ' + error.message);
    }
  };

  const handleCancelEdit = () => {
    if (!pendingEdit) return;
    
    try {
      // エディタを元のコードに戻す
      if (editorRef?.current?.view) {
        const view = editorRef.current.view;
        const state = view.state;
        const transaction = state.update({
          changes: {
            from: 0,
            to: state.doc.length,
            insert: pendingEdit.original
          }
        });
        view.dispatch(transaction);
      }
      
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: '変更をキャンセルしました。'
        }
      ]);
      
      setPendingEdit(null);
      setDetectedIntent(null);
    } catch (error) {
      console.error('Failed to cancel edit:', error);
    }
  };

  const handleReviseEdit = () => {
    if (!pendingEdit) return;
    
    // 修正依頼をチャットに追加
    setInput('もう少し詳しく修正してください。');
    setPendingEdit(null);
  };

  const handleUndoEdit = () => {
    if (editHistory.length === 0 || !editorRef?.current?.view) return;
    
    const lastEdit = editHistory[editHistory.length - 1];
    
    try {
      const view = editorRef.current.view;
      const state = view.state;
      const transaction = state.update({
        changes: {
          from: 0,
          to: state.doc.length,
          insert: lastEdit.original
        }
      });
      view.dispatch(transaction);
      
      setEditHistory((prev) => prev.slice(0, -1));
      
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: '↩️ 前の状態に戻しました。'
        }
      ]);
    } catch (error) {
      console.error('Failed to undo edit:', error);
      alert('元に戻す操作に失敗しました: ' + error.message);
    }
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    try {
      if (messages.length > 1 || (messages.length === 1 && messages[0].content !== INITIAL_MESSAGE.content)) {
        localStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify(messages));
      }
    } catch (error) {
      console.error('Failed to save chat history:', error);
    }
  }, [messages]);

  const handleReset = () => {
    localStorage.removeItem(CHAT_HISTORY_KEY);
    setMessages([INITIAL_MESSAGE]);
  };

  const handleStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setLoading(false);
  };

  const handleSend = async () => {
    if (!input.trim()) {
      return;
    }
  
    const userMessage = { role: 'user', content: input.trim() };
    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    const userInput = input.trim();
    setInput('');
    setLoading(true);
  
    const assistantIndex = newMessages.length;
    assistantIndexRef.current = assistantIndex;
    
    // エディタの内容を取得
    let editorContent = '';
    let editorHasContent = false;
    try {
      if (editorRef?.current?.view) {
        editorContent = editorRef.current.view.state.doc.toString();
        editorHasContent = editorContent.trim().length > 0;
      }
    } catch (e) {
      console.error('Failed to get editor content:', e);
    }
    
    // インテント検出
    const intent = detectIntent(userInput, hasSelection, editorHasContent);
    setDetectedIntent(intent);
    console.log('Detected intent:', intent);

    setMessages((prev) => [...prev, { role: 'assistant', content: '' }]);
  
    const messagesForApi = newMessages.filter(msg => msg.content !== INITIAL_MESSAGE.content);

    const isCodeRequest = intent === 'edit' || intent === 'generate';
    
    // エディタコンテキストの追加（常に追加）
    try {
      if (editorRef?.current?.view) {
        const view = editorRef.current.view;
        const state = view.state;
        const isPlaying = editorRef.current.playing || false;
        const currentError = editorRef.current.error?.message || null;
        const fullCode = state.doc.toString();
        const cursorPos = state.selection.main.from;
        const cursorLine = state.doc.lineAt(cursorPos).number;
        const totalLines = state.doc.lines;
        
        const contextLines = [
          '=== EDITOR_CONTEXT ===',
          '',
          '【エディタの全コード】',
          '```strudel',
          fullCode,
          '```',
          '',
          '【エディタの状態】',
          `- カーソル位置: ${cursorLine}行目 (全${totalLines}行)`,
          `- 再生状態: ${isPlaying ? '再生中' : '停止中'}`,
          `- エラー: ${currentError || 'なし'}`,
        ];
        
        if (hasSelection && selectedText) {
          contextLines.push('', '【選択範囲】', '```strudel', selectedText, '```');
        }
        
        contextLines.push('', '=== END_EDITOR_CONTEXT ===');
        
        messagesForApi.push({ role: 'system', content: contextLines.join('\n') });
      }
    } catch (e) {
      console.error('Failed to extract editor context:', e);
    }

    // インテント別のシステムプロンプト
    if (intent === 'edit') {
      messagesForApi.push({
        role: 'system',
        content: `【編集モード - 必須指示】
ユーザーは既存のコードを修正したいと指示しています。

【絶対厳守】出力ルール:
1. 説明文は一切不要です
2. コードブロック（\`\`\`strudel）で囲んだ、修正後の完全なコードのみを出力してください
3. 【重要】エディタの全コード（EDITOR_CONTEXTに記載）を必ず含め、指示された箇所を修正した状態で出力してください
4. 一部のコードだけでなく、必ず全体を出力してください
5. コメントは既存のものを維持し、新規追加は最小限にしてください

例1:
エディタのコード: setcps(100/60/4)\n$: s("bd*4")
ユーザー: 「テンポを140に上げて」
あなたの出力:
\`\`\`strudel
setcps(140/60/4)
$: s("bd*4")
\`\`\`

例2:
エディタのコード: $: s("bd*4")
ユーザー: 「リバーブを追加して」
あなたの出力:
\`\`\`strudel
$: s("bd*4").room(0.5)
\`\`\`

【禁止事項】
❌ 説明文を含めること
❌ 変更箇所だけを出力すること（必ず全体を出力）
❌ コードブロックを使わないこと`
      });
    } else if (intent === 'generate') {
      messagesForApi.push({
        role: 'system',
        content: `【生成モード】
ユーザーは新しいコードを作成したいと指示しています。

出力ルール:
1. 簡潔な説明（1-2行）
2. コードブロック（\`\`\`strudel）で囲んだ実行可能なコード
3. 必要に応じて補足説明

【重要】
- EDITOR_CONTEXTに既存のコードが記載されている場合でも、それは参考情報です
- 新規に追加・作成するコードのみを生成してください
- 既存のコードを含めたり、重複させたりしないでください

例:
エディタのコード: $: s("bd*4")
ユーザー: 「ハイハットを追加して」
あなたの出力:
「ハイハットパターンを追加します：

\`\`\`strudel
$: s("[~ hh]*4")
\`\`\`

このコードをエディタに追加してください。」

【禁止事項】
❌ 既存のコード（$: s("bd*4")）を含めること
❌ 既存コードと新規コードを統合すること`
      });
    }
    // questionの場合は特別なプロンプト不要
    const requestPayload = JSON.stringify({ messages: messagesForApi });

    const url = `/api/chat`;

    abortControllerRef.current = new AbortController();
    const { signal } = abortControllerRef.current;

    try {
      const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: requestPayload, signal });
  
      if (!response.ok) {
        const errorText = await response.text();
        let errorMsg = `APIエラー: ${response.status}`;
        try {
          const errorData = JSON.parse(errorText);
          if (errorData.details && errorData.details.message) {
            const detailMsg = errorData.details.message;
            if (detailMsg.includes('Rate limit')) {
              errorMsg = 'OpenAI APIのレート制限に達しました。数分待ってから再試行してください。';
            } else {
              errorMsg = detailMsg;
            }
          } else if (errorData.error) {
            errorMsg = errorData.error;
          }
        } catch (e) {
          errorMsg += `: ${errorText}`;
        }
        throw new Error(errorMsg);
      }
  
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let assistantAccum = '';
  
      // 編集モードの場合はチャットに表示しない
      const shouldDisplayInChat = intent !== 'edit';
      
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
  
        const chunk = decoder.decode(value, { stream: true });
        assistantAccum += chunk;

        if (shouldDisplayInChat) {
          setMessages((prev) => {
            const updatedMessages = [...prev];
            const lastMessage = updatedMessages[updatedMessages.length - 1];
            if (lastMessage.role === 'assistant') {
              lastMessage.content += chunk;
            }
            return updatedMessages;
          });
        }
      }

      // レスポンス処理
      if (intent === 'edit') {
        // 編集モード: エディタに直接適用してAccept/Rejectを待つ
        const blocks = extractCodeBlocks(assistantAccum || '');
        const preferred = blocks.filter(b => ['js', 'javascript', 'strudel'].includes((b.language || '').toLowerCase()));
        
        let generatedCode = null;
        if (preferred.length > 0) {
          generatedCode = preferred[0].code;
        } else if (blocks.length > 0) {
          generatedCode = blocks[0].code;
        } else {
          // コードブロックがない場合は全文をコードとして扱う
          generatedCode = assistantAccum.trim();
        }
        
        if (generatedCode && editorRef?.current?.view) {
          try {
            // エディタに一時的に適用
            const view = editorRef.current.view;
            const state = view.state;
            const transaction = state.update({
              changes: {
                from: 0,
                to: state.doc.length,
                insert: generatedCode
              }
            });
            view.dispatch(transaction);
            
            // pendingEditを設定（Accept/Rejectを待つ状態）
            setPendingEdit({
              original: editorContent,
              modified: generatedCode,
              assistantIndex: assistantIndex,
              userMessage: userInput
            });
            
            // チャットメッセージから削除（編集モードでは表示しない）
            setMessages((prev) => prev.slice(0, -1));
          } catch (error) {
            console.error('Failed to apply edit to editor:', error);
            setMessages((prev) => {
              const updatedMessages = [...prev];
              const lastMessage = updatedMessages[updatedMessages.length - 1];
              if (lastMessage.role === 'assistant') {
                lastMessage.content = 'エディタへの適用に失敗しました: ' + error.message;
              }
              return updatedMessages;
            });
          }
        } else {
          // コードが抽出できなかった場合はエラー表示
          setMessages((prev) => {
            const updatedMessages = [...prev];
            const lastMessage = updatedMessages[updatedMessages.length - 1];
            if (lastMessage.role === 'assistant') {
              lastMessage.content = 'コードを抽出できませんでした。もう一度試してください。';
            }
            return updatedMessages;
          });
        }
      } else {
        // 生成モードまたは質問モード: 通常の表示（既に表示済み）
        // 何もしない
      }
      
      setLoading(false);
  
    } catch (error) {
      setLoading(false);
      if (error.name === 'AbortError') {
        setMessages((prev) => {
          const updatedMessages = [...prev];
          const lastMessage = updatedMessages[updatedMessages.length - 1];
          if (lastMessage.role === 'assistant' && lastMessage.content === '') {
            lastMessage.content = 'AIからの応答を停止しました。';
          }
          return updatedMessages;
        });
      } else {
        console.error('Chat error:', error);
        setMessages((prev) => {
          const updatedMessages = [...prev];
          const lastMessage = updatedMessages[updatedMessages.length - 1];
          if (lastMessage.role === 'assistant' && lastMessage.content === '') {
            lastMessage.content = `エラーが発生しました: ${error.message}`;
          } else {
            updatedMessages.push({ role: 'assistant', content: `エラーが発生しました: ${error.message}` });
          }
          return updatedMessages;
        });
      }
    } finally {
      setLoading(false);
      if (abortControllerRef.current) {
        abortControllerRef.current = null;
      }
    }
  };

  return (
    <div
      id="chat-window"
      className="fixed bottom-5 right-5 bg-[#1e1e1e] border border-[#3e3e3e] shadow-2xl flex flex-col z-40"
      style={{ width: `${size.width}px`, height: `${size.height}px` }}
    >
      <div className="resize-handle-t absolute top-0 left-0 w-full h-2 cursor-ns-resize"></div>
      <div className="resize-handle-l absolute top-0 left-0 w-2 h-full cursor-ew-resize"></div>
      <div className="resize-handle-tl absolute top-0 left-0 w-3 h-3 cursor-nwse-resize"></div>

      <header className="p-3 border-b border-[#3e3e3e] bg-[#252526] text-[#cccccc] font-semibold text-sm flex justify-between items-center flex-shrink-0">
        <div className="flex items-center gap-2">
          <span>AI Chat</span>
          {detectedIntent && (
            <span className="text-xs px-2 py-0.5 bg-[#3e3e3e] text-[#cccccc]">
              {detectedIntent === 'edit' && '編集'}
              {detectedIntent === 'generate' && '生成'}
              {detectedIntent === 'question' && '質問'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {editHistory.length > 0 && (
            <button 
              onClick={handleUndoEdit} 
              className="text-[#cccccc] hover:text-white"
              title="前の状態に戻す"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
              </svg>
            </button>
          )}
          <button onClick={handleReset} className="text-[#cccccc] hover:text-white" title="Reset conversation">
            <ArrowPathIcon className="h-5 w-5" />
          </button>
          <button onClick={onClose} className="text-gray-400 hover:text-white" title="Close chat">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </header>
      
      <main className="flex-1 p-4 overflow-y-auto space-y-4">
        {messages.map((msg, index) => {
          const prevMsg = index > 0 ? messages[index - 1] : null;
          const showSeparator = prevMsg && prevMsg.role === 'user' && msg.role === 'assistant';

          if (isLoading && index === messages.length - 1 && msg.role === 'assistant' && msg.content === '') {
            return null;
          }

          if (msg.role !== 'assistant') {
            return (
              <React.Fragment key={index}>
                {showSeparator && <hr className="my-4 border-[#3e3e3e]" />}
                <ChatMessage message={msg} onInsertCode={onInsertCode} />
              </React.Fragment>
            );
          }

          const blocks = extractCodeBlocks(msg.content || '');
          const preferred = blocks.filter(b => ['js', 'javascript', 'strudel'].includes((b.language || '').toLowerCase()));

          return (
            <React.Fragment key={index}>
              {showSeparator && <hr className="my-4 border-[#3e3e3e]" />}
              <ChatMessage message={msg} onInsertCode={onInsertCode} hideInlineInsert={true} />

              {blocks.length > 0 && (
                <div className="px-4 mt-2 flex flex-col items-end">
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        try {
                          if (preferred.length === 1) {
                            if (typeof onInsertCodeInstant === 'function') {
                              onInsertCodeInstant(preferred[0].code);
                            } else {
                              onInsertCode?.(preferred[0].code);
                            }
                            return;
                          }
                          if (preferred.length > 1) {
                            setChooserMode('insert');
                            setOpenChooserIndex(openChooserIndex === index ? null : index);
                            return;
                          }

                          const proceed = window.confirm(
                            'AIの返答はStrudel/JavaScriptではない可能性があります。挿入するとエラーが発生するかもしれません。挿入しますか？'
                          );
                          if (proceed && blocks.length > 0) {
                            if (typeof onInsertCodeInstant === 'function') {
                              onInsertCodeInstant(blocks[0].code);
                            } else {
                              onInsertCode?.(blocks[0].code);
                            }
                          }
                        } catch (err) {
                          console.error('onInsertCode handler threw:', err);
                        }
                      }}
                      className={`px-3 py-1 rounded text-sm ${preferred.length > 0 ? 'bg-[#0e639c] hover:bg-[#1177bb] text-white' : 'bg-[#6c6c6c] hover:bg-[#7c7c7c] text-white'}`}
                      title={preferred.length > 0 ? 'AIの提案をエディタに挿入します' : 'AIの返答がJSではありません。挿入前に確認が必要です'}
                    >
                      エディタに反映
                    </button>
                    {hasSelection && blocks.length > 0 && (
                      <button
                        onClick={async () => {
                          try {
                            if (preferred.length === 1) {
                              await checkSyntaxThenReplace(preferred[0].code, index, null);
                              return;
                            }
                            if (preferred.length > 1) {
                              setChooserMode('replace');
                              setOpenChooserIndex(openChooserIndex === index ? null : index);
                              return;
                            }

                            const proceed = window.confirm(
                              'AIの返答はStrudel/JavaScriptではない可能性があります。選択範囲を置き換えるとエラーが発生するかもしれません。置き換えますか？'
                            );
                            if (proceed && blocks.length > 0) {
                              await checkSyntaxThenReplace(blocks[0].code, index, null);
                            }
                          } catch (err) {
                            console.error('onReplaceSelection handler threw:', err);
                          }
                        }}
                        className={`px-3 py-1 rounded text-sm bg-[#0e639c] hover:bg-[#1177bb] text-white`}
                        title={'選択範囲をAIの提案で置き換えます'}
                      >
                        選択範囲を置き換え
                      </button>
                    )}
                  </div>

                  {openChooserIndex === index && blocks.length > 1 && (
                    <div className="mt-2 w-64 bg-[#252526] border border-[#3e3e3e] shadow-lg p-1" role="menu">
                      {blocks.map((b, bi) => (
                        <button
                          key={bi}
                          onClick={async () => {
                            try {
                              if (chooserMode === 'replace') {
                                await checkSyntaxThenReplace(b.code, index, null);
                              } else {
                                if (typeof onInsertCodeInstant === 'function') {
                                  onInsertCodeInstant(b.code);
                                } else {
                                  onInsertCode?.(b.code);
                                }
                              }
                            } catch (err) {
                              console.error('chooser handler threw:', err);
                            }
                            setOpenChooserIndex(null);
                          }}
                          className="w-full text-left px-2 py-1 hover:bg-[#2a2d2e]"
                        >
                          <div className="text-xs text-gray-300">{b.language}</div>
                          <div className="truncate text-sm text-gray-100">{b.code.split('\n')[0]}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </React.Fragment>
          );
        })}
        {(isLoading || isRetrying) && messages.length > 0 && messages[messages.length - 1]?.role === 'assistant' && messages[messages.length - 1]?.content === '' && (
          <div className="flex flex-col gap-2">
            <div className="flex justify-start">
              <div className="bg-[#2d2d30] px-4 py-2">
                <div className="typing-indicator">
                  <span></span>
                  <span></span>
                  <span></span>
                </div>
              </div>
            </div>
            {isRetrying && (
              <div className="text-xs text-gray-400">AI is self-correcting...</div>
            )}
          </div>
        )}
        <div ref={messagesEndRef} />
      </main>
      <footer className="p-3 border-t border-[#3e3e3e] bg-[#252526] flex-shrink-0">
        <div className="flex gap-2">
            <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onCompositionStart={() => setIsComposing(true)}
            onCompositionEnd={() => setIsComposing(false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !isComposing && !isLoading) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="メッセージを入力..."
            className="flex-1 p-2 bg-[#3c3c3c] border border-[#3e3e3e] text-[#cccccc] focus:outline-none focus:ring-1 focus:ring-[#007acc]"
            disabled={isLoading || isRetrying}
          />
          {isLoading ? (
            <button
              onClick={handleStop}
              className="p-2 bg-[#3c3c3c] text-white font-semibold hover:bg-[#505050] flex items-center justify-center w-10 h-10"
              title="Stop generation"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
                <path fillRule="evenodd" d="M4.5 7.5a3 3 0 0 1 3-3h9a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3v-9Z" clipRule="evenodd" />
              </svg>
            </button>
          ) : (
            <button
              onClick={handleSend}
              className="p-2 bg-[#0e639c] text-white font-semibold disabled:bg-[#3c3c3c] disabled:cursor-not-allowed hover:bg-[#1177bb] flex items-center justify-center w-10 h-10"
              disabled={!input.trim()}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="currentColor"
                className="w-5 h-5"
              >
                <path d="M3.478 2.405a.75.75 0 00-.926.94l2.432 7.905H13.5a.75.75 0 010 1.5H4.984l-2.432 7.905a.75.75 0 00.926.94 60.519 60.519 0 0018.445-8.986.75.75 0 000-1.218A60.517 60.517 0 003.478 2.405z" />
              </svg>
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}

export default Chat;
