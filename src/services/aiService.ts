import { AppSettings, ChatMessage, ChatSource, Tab } from '../types/browser';

export class AIService {
  static async chatWithTabs(
    query: string,
    tabs: Tab[],
    history: ChatMessage[],
    settings: AppSettings
  ): Promise<{ response: string; sources: ChatSource[] }> {
    // Collect context from tabs
    const validTabs = tabs.filter(t => t.extractedText && t.extractedText.trim().length > 0);
    
    const sources: ChatSource[] = validTabs.map(t => ({
      tabId: t.id,
      title: t.title || 'Untitled Tab',
      url: t.url,
      excerpt: t.extractedText ? t.extractedText.slice(0, 150) + '...' : undefined
    }));

    // Build context string
    const tabsContext = validTabs.map((t, idx) => {
      const truncatedText = t.extractedText ? t.extractedText.slice(0, 4000) : 'No content available';
      return `--- TAB [${idx + 1}]: "${t.title}" (${t.url}) ---\n${truncatedText}\n`;
    }).join('\n\n');

    const systemPrompt = `You are Mark, an AI-native browser assistant designed like Dia. 
You synthesize information across the user's open tabs to answer questions, compare data, find links, and produce crisp insights.
Always cite which tab or URL you got specific facts from (e.g. "[Tab 1: Title]").
If the tabs don't contain the answer, state that clearly and provide helpful reasoning based on general knowledge.`;

    // 1. Try Gemini if configured
    let providerError: string | null = null;
    if (settings.aiProvider === 'gemini' && settings.geminiApiKey) {
      try {
        const response = await this.callGemini(query, systemPrompt, tabsContext, settings.geminiApiKey);
        return { response, sources };
      } catch (err: any) {
        providerError = `Gemini API error: ${err?.message || 'Request failed'}`;
        console.warn(providerError);
      }
    }

    // 2. Try OpenAI if configured
    if (settings.aiProvider === 'openai' && settings.openaiApiKey) {
      try {
        const response = await this.callOpenAI(query, systemPrompt, tabsContext, settings.openaiApiKey);
        return { response, sources };
      } catch (err: any) {
        providerError = `OpenAI API error: ${err?.message || 'Request failed'}`;
        console.warn(providerError);
      }
    }

    // 3. Try Ollama if configured
    if (settings.aiProvider === 'ollama') {
      try {
        const response = await this.callOllama(query, systemPrompt, tabsContext, settings.ollamaEndpoint);
        return { response, sources };
      } catch (err: any) {
        providerError = `Ollama error: ${err?.message || 'Could not reach local server'}`;
        console.warn(providerError);
      }
    }

    // 4. Built-in Smart Synthesizer (Works out of the box with zero setup)
    const fallback = this.generateSmartLocalResponse(query, validTabs, sources);
    if (providerError) {
      fallback.response = `⚠️ **${providerError}** — showing local cross-tab fallback.\n\n` + fallback.response;
    }
    return fallback;
  }

  static async summarizePage(tab: Tab, settings: AppSettings): Promise<string> {
    const text = tab.extractedText || '';
    if (!text || text.length < 50) {
      return `This page doesn't have sufficient readable text to generate a full summary.`;
    }

    const summaryPrompt = `Summarize this web page in 3 clear bullet points followed by 2 key takeaways:\n\nTitle: ${tab.title}\nURL: ${tab.url}\n\nContent:\n${text.slice(0, 6000)}`;
    const summarySystem = `You are Mark Browser's instant page summarizer. Keep it dense, high-signal, and actionable.`;

    if (settings.aiProvider === 'gemini' && settings.geminiApiKey) {
      try {
        return await this.callGemini(summaryPrompt, summarySystem, '', settings.geminiApiKey);
      } catch (e) {
        console.error(e);
      }
    } else if (settings.aiProvider === 'openai' && settings.openaiApiKey) {
      try {
        return await this.callOpenAI(summaryPrompt, summarySystem, '', settings.openaiApiKey);
      } catch (e) {
        console.error(e);
      }
    } else if (settings.aiProvider === 'ollama') {
      try {
        return await this.callOllama(summaryPrompt, summarySystem, '', settings.ollamaEndpoint);
      } catch (e) {
        console.error(e);
      }
    }

    // Default smart summary extraction
    const sentences = text.split(/(?<=[.?!])\s+/).filter(s => s.trim().length > 30);
    const keySentences = sentences.slice(0, 4);
    return `### ⚡ Summary for "${tab.title}"\n\n` +
      keySentences.map(s => `• ${s.trim()}`).join('\n') +
      `\n\n💡 **Key Takeaway:** Found on [${tab.url}](${tab.url}) with active cross-tab indexing enabled.`;
  }

  private static async callGemini(query: string, systemPrompt: string, context: string, apiKey: string): Promise<string> {
    const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
    
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: [
          {
            role: 'user',
            parts: [
              { text: context ? `Here is the content of my currently open tabs:\n\n${context}\n\nUser Question:\n${query}` : query }
            ]
          }
        ],
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 1200
        }
      })
    });

    if (!res.ok) {
      throw new Error(`Gemini error: ${res.status} ${await res.text()}`);
    }

    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text || 'No response generated.';
  }

  private static async callOpenAI(query: string, systemPrompt: string, context: string, apiKey: string): Promise<string> {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `Open Tabs Context:\n${context}\n\nQuestion: ${query}` }
        ]
      })
    });

    if (!res.ok) throw new Error(`OpenAI error: ${res.status}`);
    const data = await res.json();
    return data.choices?.[0]?.message?.content || 'No response generated.';
  }

  private static async callOllama(query: string, systemPrompt: string, context: string, endpoint: string): Promise<string> {
    const url = (endpoint || 'http://localhost:11434').replace(/\/$/, '') + '/api/generate';
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'llama3',
        prompt: `${systemPrompt}\n\nTabs Context:\n${context}\n\nUser Question: ${query}`,
        stream: false
      })
    });

    if (!res.ok) throw new Error(`Ollama error: ${res.status}`);
    const data = await res.json();
    return data.response || 'No response from Ollama.';
  }

  private static generateSmartLocalResponse(query: string, tabs: Tab[], sources: ChatSource[]): { response: string; sources: ChatSource[] } {
    if (tabs.length === 0) {
      return {
        response: `I'm ready to synthesize across your tabs! Open a few articles, docs, or web pages, and I'll analyze and compare them for you. (Tip: You can also connect your Gemini, OpenAI, or Ollama API key in Settings ⚙️).`,
        sources: []
      };
    }

    const lowerQuery = query.toLowerCase();
    
    // Check if query matches specific keywords
    const matches: Array<{ tabTitle: string; matchedText: string; url: string }> = [];
    tabs.forEach(tab => {
      const text = tab.extractedText || '';
      const paragraphs = text.split('\n\n').filter(p => p.trim().length > 30);
      const queryWords = lowerQuery.split(' ').filter(w => w.length > 3);
      
      for (const p of paragraphs) {
        if (queryWords.some(w => p.toLowerCase().includes(w))) {
          matches.push({ tabTitle: tab.title, matchedText: p.slice(0, 200), url: tab.url });
          break;
        }
      }
    });

    let resp = `### 🧠 Cross-Tab Synthesis for: "${query}"\n\n`;
    resp += `Analyzed **${tabs.length} open tab${tabs.length > 1 ? 's' : ''}**:\n\n`;

    tabs.forEach((t, i) => {
      resp += `* **[Tab ${i + 1}] [${t.title}](${t.url})**: Cleanly parsed (${t.extractedText ? Math.round(t.extractedText.length / 5) : 0} estimated tokens).\n`;
    });

    if (matches.length > 0) {
      resp += `\n#### 🎯 Relevant Excerpts Found:\n`;
      matches.forEach(m => {
        resp += `> "${m.matchedText}..."\n*(Source: [${m.tabTitle}](${m.url}))*\n\n`;
      });
    } else {
      resp += `\n#### 💡 Synthesis Summary:\n`;
      resp += `Across your open tabs, the core focus spans **${tabs.map(t => `"${t.title.slice(0, 30)}"`).join(', ')}**.\n`;
    }

    resp += `\n---\n*✨ Tip: Connect your Gemini API key in **Settings (⚙️)** for deep natural-language answers and live web reasoning.*`;

    return { response: resp, sources };
  }
}
