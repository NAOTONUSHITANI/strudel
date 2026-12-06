// REAL STRUDEL EXECUTION VALIDATION
// Uses the actual Strudel REPL from the editor to validate code
// This is the ONLY reliable way to know if code will work

let globalRepl = null;

// Initialize with the REPL from the editor
export function setGlobalRepl(repl) {
  console.log('[validateCodeSafe] Global REPL set:', !!repl);
  globalRepl = repl;
}

export async function validateCodeSafe(code) {
  console.log('[validateCodeSafe] START');
  console.log('[validateCodeSafe] Input:', code.substring(0, 150));
  
  // Extract code from markdown blocks (if present)
  let actualCode = code.trim();
  const codeBlockMatch = code.match(/```(?:strudel|js|javascript)\n?([\s\S]*?)```/);
  if (codeBlockMatch) {
    actualCode = codeBlockMatch[1].trim();
    console.log('[validateCodeSafe] Extracted from code block');
  }
  
  // Validate not empty
  if (!actualCode) {
    console.log('[validateCodeSafe] ERROR: Empty code');
    return { isValid: false, error: 'コードが空です' };
  }
  
  // Check for explanation text (not actual code)
  const hasStrudelPatterns = /(\$:|sound|note|stack|s\(|bd|hh|cp|snare|setcpm|slow|fast)/.test(actualCode);
  const isExplanation = /(コードは.*で囲む|申し訳|できません|わかりません)/.test(actualCode);
  
  if (isExplanation && !hasStrudelPatterns) {
    console.log('[validateCodeSafe] ERROR: Explanation text detected');
    return { isValid: false, error: 'AIが説明文を返しました（コードではありません）' };
  }
  
  console.log('[validateCodeSafe] Code:', actualCode.substring(0, 100));
  
  // Check if REPL is available
  if (!globalRepl) {
    const errorMsg = 'REPLが初期化されていません（ページをリロードしてください）';
    console.error('[validateCodeSafe] ERROR:', errorMsg);
    return { isValid: false, error: errorMsg };
  }
  
  console.log('[validateCodeSafe] ✅ REPL available');
  
  // Clear previous errors
  if (globalRepl.state) {
    globalRepl.state.evalError = null;
    globalRepl.state.schedulerError = null;
  }
  
  // Execute with Strudel REPL (no autostart to prevent audio)
  console.log('[validateCodeSafe] Executing with REPL...');
  try {
    await globalRepl.evaluate(actualCode, false);
    
    // Check for errors in REPL state
    if (globalRepl.state?.evalError) {
      const errMsg = globalRepl.state.evalError.message || globalRepl.state.evalError.toString();
      console.log('[validateCodeSafe] ERROR from REPL state:', errMsg);
      return { isValid: false, error: errMsg };
    }
    
    if (globalRepl.state?.schedulerError) {
      const errMsg = globalRepl.state.schedulerError.message || globalRepl.state.schedulerError.toString();
      console.log('[validateCodeSafe] ERROR from scheduler:', errMsg);
      return { isValid: false, error: errMsg };
    }
    
    console.log('[validateCodeSafe] ✅ SUCCESS - Code executed without errors');
    return { isValid: true };
    
  } catch (err) {
    // This catch might not be reached since REPL catches internally
    console.log('[validateCodeSafe] ERROR (caught):', err.message);
    return { isValid: false, error: err.message };
  }
}

export default validateCodeSafe;
