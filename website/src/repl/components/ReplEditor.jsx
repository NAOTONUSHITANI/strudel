import { addHighlight, highlightField } from '@strudel/codemirror/codemirror.mjs';
import { EditorSelection, StateField, StateEffect } from '@codemirror/state';
import { Decoration, EditorView } from '@codemirror/view';
import { useState, useEffect, useRef } from 'react';
import Loader from '@src/repl/components/Loader';
import { HorizontalPanel, VerticalPanel } from '@src/repl/components/panel/Panel';
import { Code } from '@src/repl/components/Code';
import UserFacingErrorMessage from '@src/repl/components/UserFacingErrorMessage';
import { Header } from './Header';
import { useSettings } from '@src/settings.mjs';
import { TemplateSelector } from '@components/TemplateSelector.jsx';
import { Chat } from '@components/Chat.jsx';

// StateEffect for pending approval highlight
const setPendingHighlight = StateEffect.define();
const clearPendingHighlight = StateEffect.define();

// StateField to manage pending approval decoration
const pendingApprovalField = StateField.define({
  create() {
    return Decoration.none;
  },
  update(decorations, tr) {
    decorations = decorations.map(tr.changes);
    for (let effect of tr.effects) {
      if (effect.is(setPendingHighlight)) {
        const { from, to } = effect.value;
        const deco = Decoration.mark({
          class: 'cm-pending-approval',
          attributes: { style: 'background-color: rgba(34, 197, 94, 0.25);' },
        }).range(from, to);
        decorations = Decoration.set([deco]);
      } else if (effect.is(clearPendingHighlight)) {
        decorations = Decoration.none;
      }
    }
    return decorations;
  },
  provide: f => EditorView.decorations.from(f),
});

function CodeRatioBar({ ratio }) {
  const userRatio = 100 - ratio;
  const aiColor = '#22d3ee'; // Vibrant Cyan
  const userColor = '#d946ef'; // Vibrant Magenta

  const glowStyle = (color) => ({
    boxShadow: `0 0 2px ${color}, 0 0 5px ${color}80, 0 0 10px ${color}60`,
    textShadow: `0 0 2px ${color}80`,
  });

  return (
    <div className="flex items-center gap-4 px-4 py-1.5 text-xs bg-black/50 backdrop-blur-sm border-t border-cyan-500/20">
      <div className="w-24 font-mono text-cyan-300" style={glowStyle(aiColor)}>Code Ratio</div>
      <div className="flex-grow h-2.5 bg-black/30 rounded-full overflow-hidden flex">
        <div
          className="h-full transition-all duration-500"
          style={{
            width: `${ratio}%`,
            backgroundColor: aiColor,
            boxShadow: glowStyle(aiColor).boxShadow,
          }}
          title={`AI: ${ratio.toFixed(1)}%`}
        />
        <div
          className="h-full transition-all duration-500"
          style={{
            width: `${userRatio}%`,
            backgroundColor: userColor,
            boxShadow: glowStyle(userColor).boxShadow,
          }}
          title={`User: ${userRatio.toFixed(1)}%`}
        />
      </div>
      <div className="w-48 font-mono text-right">
        <span style={{ color: aiColor, textShadow: glowStyle(aiColor).textShadow }}>
          AI: {ratio.toFixed(1)}%
        </span>
        <span className="mx-2 text-gray-500">|</span>
        <span style={{ color: userColor, textShadow: glowStyle(userColor).textShadow }}>
          User: {userRatio.toFixed(1)}%
        </span>
      </div>
    </div>
  );
}

export default function ReplEditor(Props) {
  const { context, ...editorProps } = Props;
  const { containerRef, editorRef: contextEditorRef, error, init, pending, view } = context;
  const settings = useSettings();
  const { panelPosition, isZen } = settings;
  const [isTemplateSelectorOpen, setTemplateSelectorOpen] = useState(false);
  const [isChatVisible, setChatVisible] = useState(false);
  const [hasSelection, setHasSelection] = useState(false);
  const [selectedText, setSelectedText] = useState('');
  const [codeRatio, setCodeRatio] = useState(0);
  const [toastMessage, setToastMessage] = useState('');
  const [showToast, setShowToast] = useState(false);
  const typingTaskRef = useRef(null);
  const [pendingApproval, setPendingApproval] = useState(null); // { from, to, originalText }
  const [pendingEditState, setPendingEditState] = useState(null); // Chatからの編集通知
  const [extensionAdded, setExtensionAdded] = useState(false);

  // pendingApprovalFieldをエディタに追加
  useEffect(() => {
    if (!view || extensionAdded) return;
    
    try {
      view.dispatch({
        effects: StateEffect.appendConfig.of([pendingApprovalField])
      });
      setExtensionAdded(true);
    } catch (e) {
      console.error('Failed to add pendingApprovalField:', e);
    }
  }, [view, extensionAdded]);

  useEffect(() => {
    if (!view) return;

    // Handler for custom cm-update events emitted by the editor wrapper.
    const onCmUpdate = (e) => {
      try {
        const v = e.detail;
        // Update code ratio only when document changed
        if (v.docChanged) {
          const totalLength = v.state?.doc?.length || 0;
          if (totalLength === 0) {
            setCodeRatio(0);
          } else {
            const decorations = v.state.field(highlightField);
            let aiLength = 0;
            decorations.between(0, totalLength, (from, to) => {
              aiLength += to - from;
            });
            const ratio = (aiLength / totalLength) * 100;
            setCodeRatio(ratio);
          }
        }

        // Always update selection state so Chat's hasSelection stays in sync
        try {
          const sel = v.state.selection.main;
          const hasSel = Boolean(sel && sel.from !== sel.to);
          setHasSelection(hasSel);
          try {
            if (hasSel) {
              const text = v.state.doc.sliceString(sel.from, sel.to);
              setSelectedText(text);
            } else {
              setSelectedText('');
            }
          } catch (e) {
            // ignore text extraction errors
          }
        } catch (e) {
          // ignore
        }
      } catch (err) {
        console.error('onCmUpdate handler error:', err);
      }
    };

    view.dom.addEventListener('cm-update', onCmUpdate);

    // initialize selection state immediately
    try {
      const s = view.state.selection.main;
      const hasSel = s.from !== s.to;
      setHasSelection(hasSel);
      if (hasSel) {
        try {
          setSelectedText(view.state.doc.sliceString(s.from, s.to));
        } catch (e) {
          setSelectedText('');
        }
      }
    } catch (e) {
      setHasSelection(false);
    }

    return () => {
      view.dom.removeEventListener('cm-update', onCmUpdate);
    };
  }, [view]);

  const handleOpenTemplateSelector = () => {
    setTemplateSelectorOpen(true);
  };

  const handleToggleChat = () => {
    setChatVisible(prev => {
      const next = !prev;
      // when opening the chat, capture whether there's an active selection
      if (next && view && view.state) {
        try {
          const s = view.state.selection.main;
          setHasSelection(s.from !== s.to);
        } catch (e) {
          setHasSelection(false);
        }
      }
      return next;
    });
  };

  const handleInsertCode = (code) => {
    console.log('[ReplEditor.handleInsertCode] Starting, code length:', code?.length);
    if (!view) {
      console.error('[ReplEditor.handleInsertCode] ❌ Editor view is not ready');
      alert('エディタの準備ができていません。少し待ってからもう一度お試しください。');
      return;
    }
    const editorView = view;
    const state = editorView.state;
    if (!state) {
      console.error('[ReplEditor.handleInsertCode] ❌ Editor state is not available');
      alert('エディタの状態が取得できません。ページを再読み込みしてください。');
      return;
    }
    try {
      const { from, to } = state.selection.main;
      console.log('[ReplEditor.handleInsertCode] Starting typewriter animation from', from, 'to', to);
      // perform typewriter-style insertion
      startTypewriter(editorView, from, to, code, 25).catch((e) => {
        console.error('[ReplEditor.handleInsertCode] ❌ Typewriter insert failed:', e);
        alert('コードの挿入に失敗しました。もう一度お試しください。');
      });
    } catch (err) {
      console.error('[ReplEditor.handleInsertCode] ❌ Failed to start insert code:', err);
      alert('コードの挿入に失敗しました。もう一度お試しください。');
    }
      // after insertion, update selection flag
      try {
        const s = view.state.selection.main;
        setHasSelection(s.from !== s.to);
      } catch (e) {
        setHasSelection(false);
      }
  };

  const handleInsertCodeInstant = (code) => {
    console.log('[ReplEditor.handleInsertCodeInstant] Starting instant insert, code length:', code?.length);
    if (!view) {
      console.error('[ReplEditor.handleInsertCodeInstant] ❌ Editor view is not ready');
      alert('エディタの準備ができていません。少し待ってからもう一度お試しください。');
      return;
    }
    const editorView = view;
    const state = editorView.state;
    if (!state) {
      console.error('[ReplEditor.handleInsertCodeInstant] ❌ Editor state is not available');
      alert('エディタの状態が取得できません。ページを再読み込みしてください。');
      return;
    }
    try {
      const { from, to } = state.selection.main;
      console.log('[ReplEditor.handleInsertCodeInstant] Inserting at position from:', from, 'to:', to);
      const insertTo = from + code.length;
      editorView.dispatch({
        changes: { from, to, insert: code },
        selection: EditorSelection.single(insertTo),
      });
      console.log('[ReplEditor.handleInsertCodeInstant] ✅ Instant insert complete');
      editorView.focus();
    } catch (err) {
      console.error('[ReplEditor.handleInsertCodeInstant] ❌ Failed to insert code instantly:', err);
      alert('コードの挿入に失敗しました。もう一度お試しください。');
    }
    try {
      const s = view.state.selection.main;
      setHasSelection(s.from !== s.to);
    } catch (e) {
      setHasSelection(false);
    }
  };

  const handleReplaceSelection = (code) => {
    console.log('[ReplEditor.handleReplaceSelection] Starting, code length:', code?.length);
    if (!view) {
      console.error('[ReplEditor.handleReplaceSelection] ❌ Editor view is not ready');
      alert('エディタの準備ができていません。少し待ってからもう一度お試しください。');
      return;
    }
    const editorView = view;
    const state = editorView.state;
    if (!state) {
      console.error('[ReplEditor.handleReplaceSelection] ❌ Editor state is not available');
      alert('エディタの状態が取得できません。ページを再読み込みしてください。');
      return;
    }
    try {
      const { from, to } = state.selection.main;
      console.log('[ReplEditor.handleReplaceSelection] Replacing selection from', from, 'to', to);
      const originalText = state.doc.sliceString(from, to);
      console.log('[ReplEditor.handleReplaceSelection] Original text length:', originalText.length);
      console.log('[ReplEditor.handleReplaceSelection] Starting typewriter animation...');
      // typewriter-style replace
      startTypewriter(editorView, from, to, code, 25)
        .then(() => {
          console.log('[ReplEditor.handleReplaceSelection] ✅ Typewriter complete, entering pending approval state');
          try {
            // enter pending approval state
            const newTo = from + code.length;
            setPendingApproval({ from, to: newTo, originalText });
            console.log('[ReplEditor.handleReplaceSelection] Applying persistent highlight from', from, 'to', newTo);
            // apply persistent highlight decoration
            editorView.dispatch({
              effects: setPendingHighlight.of({ from, to: newTo }),
            });
            console.log('[ReplEditor.handleReplaceSelection] ✅ Pending approval state set');
            setToastMessage('選択範囲をAIで置き換えました（承認待ち）');
            setShowToast(true);
            setTimeout(() => setShowToast(false), 3000);
          } catch (e) {
            console.error('[ReplEditor.handleReplaceSelection] ❌ Failed to set pending approval state:', e);
          }
        })
        .catch((e) => {
          console.error('[ReplEditor.handleReplaceSelection] ❌ Typewriter replace failed:', e);
          alert('選択範囲の置き換えに失敗しました。もう一度お試しください。');
        });
    } catch (err) {
      console.error('[ReplEditor.handleReplaceSelection] ❌ Failed to start replace selection:', err);
      alert('選択範囲の置き換えに失敗しました。もう一度お試しください。');
    }
    // after replace, update selection flag
    try {
      const s = view.state.selection.main;
      setHasSelection(s.from !== s.to);
    } catch (e) {
      setHasSelection(false);
    }
  };

  const handleAccept = () => {
    console.log('[ReplEditor.handleAccept] User accepted replacement');
    if (view) {
      console.log('[ReplEditor.handleAccept] Clearing pending highlight');
      view.dispatch({ effects: clearPendingHighlight.of(null) });
    }
    setPendingApproval(null);
    console.log('[ReplEditor.handleAccept] ✅ Acceptance complete');
  };

  const handleReject = () => {
    console.log('[ReplEditor.handleReject] User rejected replacement');
    if (!view || !pendingApproval) {
      console.log('[ReplEditor.handleReject] ❌ No view or pending approval state');
      return;
    }
    try {
      const { from, to, originalText } = pendingApproval;
      console.log('[ReplEditor.handleReject] Reverting from', from, 'to', to, '| original length:', originalText.length);
      view.dispatch({
        changes: { from, to, insert: originalText },
        selection: EditorSelection.single(from + originalText.length),
        effects: clearPendingHighlight.of(null),
      });
      view.focus();
      console.log('[ReplEditor.handleReject] ✅ Revert complete');
    } catch (e) {
      console.error('[ReplEditor.handleReject] ❌ Reject failed:', e);
    }
    setPendingApproval(null);
  };

  const isEditorReady = !!view;

  // Typewriter helper: progressively replace range [from,to) with text
  async function startTypewriter(editorView, from, to, text, charDelay = 25) {
    // cancel previous typing task if any
    if (typingTaskRef.current) {
      typingTaskRef.current.cancelled = true;
    }
    const task = { cancelled: false };
    typingTaskRef.current = task;

    try {
      // First, remove existing range in a single transaction and set cursor at start
      editorView.dispatch({ changes: { from, to, insert: '' }, selection: EditorSelection.single(from) });
      editorView.focus();
      let pos = from;

      for (let i = 0; i < text.length; i++) {
        if (task.cancelled) throw new Error('typing cancelled');
        const ch = text[i];
        // insert one character at current position and move cursor
        editorView.dispatch({
          changes: { from: pos, to: pos, insert: ch },
          selection: EditorSelection.single(pos + 1),
        });
        pos += 1;
        // ensure cursor visible
        try { editorView.scrollPosIntoView?.(pos); } catch (e) {}
        await new Promise((r) => setTimeout(r, charDelay));
      }

      // final cursor position without highlight
      editorView.dispatch({ selection: EditorSelection.single(pos) });
      typingTaskRef.current = null;
      return;
    } finally {
      // clear task if not already
      if (typingTaskRef.current === task) typingTaskRef.current = null;
    }
  }

  return (
    <div className="h-full flex flex-col relative" {...editorProps}>
      <Loader active={pending} />
      <Header
        context={context}
        onOpenTemplateSelector={handleOpenTemplateSelector}
        onToggleChat={handleToggleChat}
        isEditorReady={isEditorReady}
      />
      <CodeRatioBar ratio={codeRatio} />
      <div className="grow flex relative overflow-hidden">
        <Code containerRef={containerRef} editorRef={contextEditorRef} init={init} pendingApprovalField={pendingApprovalField} />
        {!isZen && panelPosition === 'right' && <VerticalPanel context={context} />}
      </div>
      <UserFacingErrorMessage error={error} />
      {!isZen && panelPosition === 'bottom' && <HorizontalPanel context={context} />}
      {isTemplateSelectorOpen && (
        <TemplateSelector
          onInsert={handleInsertCode}
          onClose={() => setTemplateSelectorOpen(false)}
        />
      )}
      {isChatVisible && (
        <Chat
          onInsertCode={handleInsertCode}
          onInsertCodeInstant={handleInsertCodeInstant}
          onReplaceSelection={handleReplaceSelection}
          hasSelection={hasSelection}
          selectedText={selectedText}
          onClose={() => setChatVisible(false)}
          editorRef={{
            current: {
              view: view,
              repl: contextEditorRef?.current?.repl,
              playing: context.playing,
              error: error,
            }
          }}
          onPendingEditChange={(editState) => {
            setPendingEditState(editState);
            if (editState && view) {
              // エディタ全体をハイライト
              const docLength = view.state.doc.length;
              view.dispatch({
                effects: setPendingHighlight.of({ from: 0, to: docLength })
              });
            } else if (view) {
              // ハイライトをクリア
              view.dispatch({
                effects: clearPendingHighlight.of()
              });
            }
          }}
        />
      )}
        {showToast && (
          <div className="absolute right-4 top-4 bg-black/80 text-white px-3 py-2 rounded shadow-lg z-50 animate-fade-in">
            {toastMessage}
          </div>
        )}
        {(pendingApproval || pendingEditState) && (
          <div
            className="absolute top-20 left-1/2 transform -translate-x-1/2 flex gap-3 z-50 animate-fade-in"
          >
            <button
              onClick={pendingEditState ? pendingEditState.onApply : handleAccept}
              className="px-2 py-0.5 text-green-400 hover:text-green-300 text-xs font-medium transition-colors underline"
              title="Accept changes"
            >
              Accept
            </button>
            <button
              onClick={pendingEditState ? pendingEditState.onCancel : handleReject}
              className="px-2 py-0.5 text-red-400 hover:text-red-300 text-xs font-medium transition-colors underline"
              title="Reject and revert"
            >
              Reject
            </button>
          </div>
        )}
    </div>
  );
}
