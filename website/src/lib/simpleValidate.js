// ULTRA SIMPLE VALIDATION - NO DEPENDENCIES
// Just check if code looks valid without any execution

export function simpleValidate(code) {
  console.log('🔍 [simpleValidate] Input:', code.substring(0, 100));
  
  // Extract from code block if present
  let actualCode = code.trim();
  const match = code.match(/```(?:strudel|js|javascript)\n?([\s\S]*?)```/);
  if (match) {
    actualCode = match[1].trim();
    console.log('✂️ [simpleValidate] Extracted from block');
  }
  
  // Empty check
  if (!actualCode || actualCode.length === 0) {
    const error = 'コードが空です';
    console.log('❌ [simpleValidate] ERROR:', error);
    return { isValid: false, error };
  }
  
  // Explanation text check
  const explanationPatterns = [
    'コードは',
    '申し訳',
    'ごめん',
    'できません',
    'わかりません',
  ];
  
  const hasExplanation = explanationPatterns.some(p => actualCode.includes(p));
  const hasCode = /(\$:|sound|note|stack|s\(|bd|hh|cp)/.test(actualCode);
  
  if (hasExplanation && !hasCode) {
    const error = '説明文が返されました（コードではありません）';
    console.log('❌ [simpleValidate] ERROR:', error);
    return { isValid: false, error };
  }
  
  // Basic syntax check - unmatched brackets
  const openParens = (actualCode.match(/\(/g) || []).length;
  const closeParens = (actualCode.match(/\)/g) || []).length;
  if (openParens !== closeParens) {
    const error = `括弧の数が合いません (開: ${openParens}, 閉: ${closeParens})`;
    console.log('❌ [simpleValidate] ERROR:', error);
    return { isValid: false, error };
  }
  
  // Check for common typos/errors
  const commonErrors = [
    { pattern: /\.bank\w/, message: '.bank() の後にメソッドが直接続いています（括弧を閉じてください）' },
    { pattern: /\)\s*\.\s*\)/, message: '不正な構文: .)' },
  ];
  
  for (const { pattern, message } of commonErrors) {
    if (pattern.test(actualCode)) {
      console.log('❌ [simpleValidate] ERROR:', message);
      return { isValid: false, error: message };
    }
  }
  
  console.log('✅ [simpleValidate] SUCCESS');
  return { isValid: true };
}

export default simpleValidate;
