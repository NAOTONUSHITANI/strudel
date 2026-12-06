/**
 * DatasetRecorder - AI Fine-tuning Dataset Collection System
 * 
 * Collects successful AI-generated code samples for OpenAI fine-tuning.
 * Stores data in localStorage and exports to JSONL format.
 */

const STORAGE_KEY = 'strudel_dataset_logs';

class DatasetRecorder {
  constructor() {
    if (DatasetRecorder.instance) {
      return DatasetRecorder.instance;
    }
    DatasetRecorder.instance = this;
    this.logs = this.loadLogs();
  }

  /**
   * Load logs from localStorage
   */
  loadLogs() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch (e) {
      console.error('[DatasetRecorder] Failed to load logs:', e);
      return [];
    }
  }

  /**
   * Save logs to localStorage
   */
  saveLogs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.logs));
      console.log(`[DatasetRecorder] Saved ${this.logs.length} logs to localStorage`);
    } catch (e) {
      console.error('[DatasetRecorder] Failed to save logs:', e);
    }
  }

  /**
   * Record a single generation attempt
   * @param {Object} data - The data to record
   * @param {string} data.prompt - User's instruction
   * @param {string} data.code - Generated code
   * @param {boolean} data.isError - Validation result (true = error, false = success)
   * @param {string} data.systemPrompt - System prompt used
   * @param {string} data.errorMessage - Actual runtime error message (optional)
   */
  record({ prompt, code, isError, systemPrompt, errorMessage }) {
    console.log('📝 [DatasetRecorder.record] Called with:');
    console.log('  - prompt:', prompt?.substring(0, 50));
    console.log('  - code length:', code?.length);
    console.log('  - isError:', isError);
    console.log('  - errorMessage:', errorMessage);
    console.log('  - errorMessage type:', typeof errorMessage);
    console.log('  - errorMessage value:', JSON.stringify(errorMessage));
    
    const entry = {
      timestamp: new Date().toISOString(),
      prompt,
      code,
      isError,
      systemPrompt,
      errorMessage: errorMessage || null,
    };
    
    console.log('📝 [DatasetRecorder.record] Entry created:', {
      timestamp: entry.timestamp,
      prompt: entry.prompt?.substring(0, 30),
      isError: entry.isError,
      errorMessage: entry.errorMessage,
    });
    
    this.logs.push(entry);
    this.saveLogs();
    
    if (isError) {
      console.log(`✅ [DatasetRecorder] Recorded ERROR: "${prompt.substring(0, 30)}..." - Error: "${errorMessage || '(no message)'}"`);
    } else {
      console.log(`✅ [DatasetRecorder] Recorded SUCCESS: "${prompt.substring(0, 30)}..."`);
    }
  }

  /**
   * Get all logs
   */
  getLogs() {
    return this.logs;
  }

  /**
   * Get success count
   */
  getSuccessCount() {
    return this.logs.filter(log => !log.isError).length;
  }

  /**
   * Get error count
   */
  getErrorCount() {
    return this.logs.filter(log => log.isError).length;
  }

  /**
   * Get statistics
   */
  getStats() {
    const total = this.logs.length;
    const success = this.getSuccessCount();
    const error = this.getErrorCount();
    const successRate = total > 0 ? ((success / total) * 100).toFixed(1) : 0;
    
    return {
      total,
      success,
      error,
      successRate: `${successRate}%`,
    };
  }

  /**
   * Clear all logs
   */
  clear() {
    this.logs = [];
    localStorage.removeItem(STORAGE_KEY);
    console.log('[DatasetRecorder] Cleared all logs');
  }

  /**
   * Export error logs to JSON for analysis
   * Downloads as a .json file
   */
  exportErrorsToJSON() {
    // Filter only error entries
    const errorLogs = this.logs.filter(log => log.isError);
    
    if (errorLogs.length === 0) {
      alert('No error logs to export.');
      return;
    }

    // Create readable JSON with error analysis
    const jsonContent = JSON.stringify(errorLogs, null, 2);
    
    // Create blob and download
    const blob = new Blob([jsonContent], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `strudel-errors-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    
    console.log(`[DatasetRecorder] Exported ${errorLogs.length} error entries to JSON`);
    alert(`エラーデータ ${errorLogs.length} 件をエクスポートしました！\n\nシステムプロンプト改善に活用してください。`);
  }

  /**
   * Export successful logs to JSONL format for OpenAI fine-tuning
   * Downloads as a .jsonl file
   */
  exportToJSONL() {
    // Filter only successful entries
    const successfulLogs = this.logs.filter(log => !log.isError);
    
    if (successfulLogs.length === 0) {
      alert('No successful logs to export. Run data collection first.');
      return;
    }

    // Convert to JSONL format
    const jsonlLines = successfulLogs.map(log => {
      const messages = [
        {
          role: 'system',
          content: log.systemPrompt || 'You are a Strudel music programming assistant.',
        },
        {
          role: 'user',
          content: log.prompt,
        },
        {
          role: 'assistant',
          content: `\`\`\`strudel\n${log.code}\n\`\`\``,
        },
      ];
      
      return JSON.stringify({ messages });
    });

    const jsonlContent = jsonlLines.join('\n');
    
    // Create blob and download
    const blob = new Blob([jsonlContent], { type: 'application/jsonl' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `strudel-dataset-${new Date().toISOString().split('T')[0]}.jsonl`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    
    console.log(`[DatasetRecorder] Exported ${successfulLogs.length} successful entries to JSONL`);
    alert(`Successfully exported ${successfulLogs.length} entries to JSONL format!`);
  }

  /**
   * Export all logs (success + error) to JSON for complete analysis
   * Downloads as a .json file
   */
  exportAllToJSON() {
    if (this.logs.length === 0) {
      alert('No logs to export.');
      return;
    }

    const jsonContent = JSON.stringify(this.logs, null, 2);
    
    const blob = new Blob([jsonContent], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `strudel-all-logs-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    
    console.log(`[DatasetRecorder] Exported all ${this.logs.length} logs to JSON`);
    alert(`全ログ ${this.logs.length} 件をエクスポートしました！`);
  }
}

// Export singleton instance
const datasetRecorder = new DatasetRecorder();
export default datasetRecorder;
