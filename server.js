require('dotenv').config();
const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// 讯飞星辰API配置（从环境变量读取）
const XUNFEI_CONFIG = {
  apiKey: process.env.XUNFEI_API_KEY,
  apiSecret: process.env.XUNFEI_API_SECRET,
  modelId: process.env.XUNFEI_MODEL_ID || 'astron-code-latest',
  baseUrl: process.env.XUNFEI_BASE_URL || 'https://maas-coding-api.cn-huabei-1.xf-yun.com/v2'
};

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 存储对话历史
const conversations = new Map();

async function callXunfeiAPI(message, sessionId) {
  if (!conversations.has(sessionId)) {
    conversations.set(sessionId, []);
  }

  const history = conversations.get(sessionId);
  history.push({ role: 'user', content: message });

  if (history.length > 20) {
    history.splice(0, history.length - 20);
  }

  const response = await fetch(`${XUNFEI_CONFIG.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${XUNFEI_CONFIG.apiKey}:${XUNFEI_CONFIG.apiSecret}`
    },
    body: JSON.stringify({
      model: XUNFEI_CONFIG.modelId,
      messages: [
        {
          role: 'system',
          content: '你是一个友好、有帮助的AI助手。请用简洁清晰的语言回答用户的问题。'
        },
        ...history
      ],
      temperature: 0.7,
      max_tokens: 2000
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`API请求失败: ${response.status} - ${errorText}`);
  }

  const data = await response.json();
  const reply = data.choices?.[0]?.message?.content || '抱歉，我没有理解你的问题。';

  history.push({ role: 'assistant', content: reply });

  return reply;
}

app.post('/api/chat', async (req, res) => {
  const { message, sessionId = 'default' } = req.body;

  if (!message) {
    return res.status(400).json({ error: '请输入消息' });
  }

  try {
    const reply = await callXunfeiAPI(message, sessionId);

    res.json({
      reply,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('API调用错误:', error.message);
    res.status(500).json({
      error: '抱歉，服务暂时不可用，请稍后再试。',
      details: error.message
    });
  }
});

app.post('/api/clear', (req, res) => {
  const { sessionId = 'default' } = req.body;
  conversations.delete(sessionId);
  res.json({ success: true, message: '对话已清除' });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`聊天机器人服务器运行在 http://localhost:${PORT}`);
  console.log('已接入讯飞星辰AI API');
});
