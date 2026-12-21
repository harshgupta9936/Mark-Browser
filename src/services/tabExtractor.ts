export const EXTRACT_PAGE_CONTENT_SCRIPT = `
(function() {
  try {
    // 1. Get meta description
    const metaDesc = document.querySelector('meta[name="description"]')?.getAttribute('content') || '';
    
    // 2. Clone document body to clean it up safely
    const clone = document.body.cloneNode(true);
    
    // 3. Remove non-content elements
    const unwantedSelectors = [
      'script', 'style', 'noscript', 'iframe', 'svg', 'nav', 'footer', 
      'header', '.ad', '.ads', '.advertisement', '#cookie-banner', '.cookie-consent'
    ];
    unwantedSelectors.forEach(sel => {
      clone.querySelectorAll(sel).forEach(el => el.remove());
    });
    
    // 4. Try to prioritize <main> or <article> if available
    const mainEl = clone.querySelector('main') || clone.querySelector('article') || clone;
    
    // 5. Extract text content cleanly
    const rawText = mainEl.innerText || mainEl.textContent || '';
    const cleanText = rawText
      .split('\\n')
      .map(line => line.trim())
      .filter(line => line.length > 0)
      .join('\\n');
      
    // 6. Extract key headings
    const headings = Array.from(document.querySelectorAll('h1, h2, h3'))
      .map(h => h.textContent?.trim())
      .filter(Boolean)
      .slice(0, 10);

    return JSON.stringify({
      title: document.title,
      url: window.location.href,
      description: metaDesc,
      headings: headings,
      text: cleanText.slice(0, 25000) // Keep first 25k chars for prompt context
    });
  } catch (err) {
    return JSON.stringify({ error: err.message, text: document.body?.innerText?.slice(0, 5000) || '' });
  }
})();
`;
