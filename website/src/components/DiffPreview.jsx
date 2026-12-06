import React from 'react';

export function DiffPreview({ original, modified, onApply, onCancel, onRevise }) {
  // シンプルな行単位の差分を生成
  const generateLineDiff = () => {
    const originalLines = original.split('\n');
    const modifiedLines = modified.split('\n');
    const diff = [];
    
    const maxLength = Math.max(originalLines.length, modifiedLines.length);
    
    for (let i = 0; i < maxLength; i++) {
      const origLine = originalLines[i];
      const modLine = modifiedLines[i];
      
      if (origLine === modLine) {
        diff.push({ type: 'unchanged', content: origLine || '' });
      } else {
        if (origLine !== undefined) {
          diff.push({ type: 'removed', content: origLine });
        }
        if (modLine !== undefined) {
          diff.push({ type: 'added', content: modLine });
        }
      }
    }
    
    return diff;
  };

  const diff = generateLineDiff();

  return (
    <div className="border-2 border-blue-500 rounded-lg p-4 mb-4 bg-blue-50">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-blue-900 flex items-center gap-2">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
          </svg>
          エディタへの変更を提案
        </h3>
      </div>

      <div className="bg-white rounded border border-gray-300 overflow-hidden mb-3">
        <div className="max-h-96 overflow-y-auto font-mono text-xs">
          {diff.map((line, idx) => (
            <div
              key={idx}
              className={`px-3 py-1 ${
                line.type === 'added'
                  ? 'bg-green-100 text-green-900'
                  : line.type === 'removed'
                  ? 'bg-red-100 text-red-900'
                  : 'text-gray-700'
              }`}
            >
              <span className="inline-block w-6 text-gray-500 select-none">
                {line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' '}
              </span>
              <span>{line.content || ' '}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="flex gap-2">
        <button
          onClick={onApply}
          className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-semibold flex items-center justify-center gap-2"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          適用
        </button>
        <button
          onClick={onCancel}
          className="flex-1 px-4 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300 font-semibold flex items-center justify-center gap-2"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
          キャンセル
        </button>
        <button
          onClick={onRevise}
          className="px-4 py-2 bg-yellow-500 text-white rounded-lg hover:bg-yellow-600 font-semibold flex items-center justify-center gap-2"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
          </svg>
          修正依頼
        </button>
      </div>
    </div>
  );
}
