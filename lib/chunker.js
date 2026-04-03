/**
 * Chunker — Utility to split large transcripts for processing.
 * Respects 6,000 TPM limit by ensuring manageable chunk sizes.
 */

/**
 * Split text into chunks approximately `maxLength` characters long.
 * Tries to split at sentence boundaries or line breaks.
 */
function splitTranscript(text, maxLength = 8000, overlap = 500) {
  if (!text || text.length <= maxLength) return [text];

  const chunks = [];
  let startIndex = 0;

  while (startIndex < text.length) {
    let endIndex = startIndex + maxLength;

    if (endIndex < text.length) {
      // Look for last line break or sentence end to avoid mid-sentence cuts
      const searchWindow = text.substring(endIndex - 500, endIndex);
      const lastLineBreak = searchWindow.lastIndexOf('\n');
      const lastSentenceEnd = searchWindow.lastIndexOf('. ');

      if (lastLineBreak !== -1) {
        endIndex = (endIndex - 500) + lastLineBreak + 1;
      } else if (lastSentenceEnd !== -1) {
        endIndex = (endIndex - 500) + lastSentenceEnd + 2;
      }
    }

    chunks.push(text.substring(startIndex, Math.min(endIndex, text.length)));
    
    // Move start index back by overlap for continuity
    startIndex = endIndex - overlap;
    
    // Safety check to avoid infinite loop
    if (startIndex < 0) startIndex = 0;
    if (endIndex >= text.length) break;
  }

  return chunks;
}

module.exports = { splitTranscript };
