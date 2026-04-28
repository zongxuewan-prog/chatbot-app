require('dotenv').config();
const express = require('express');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Database = require('better-sqlite3');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-change-in-production';

// 讯飞星辰API配置（从环境变量读取）
const XUNFEI_CONFIG = {
  apiKey: process.env.XUNFEI_API_KEY,
  apiSecret: process.env.XUNFEI_API_SECRET,
  modelId: process.env.XUNFEI_MODEL_ID || 'astron-code-latest',
  baseUrl: process.env.XUNFEI_BASE_URL || 'https://maas-coding-api.cn-huabei-1.xf-yun.com/v2'
};

// 初始化SQLite数据库
const db = new Database(path.join(__dirname, 'chatbot.db'));

// 创建表
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT DEFAULT '新对话',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (conversation_id) REFERENCES conversations(id)
  );
`);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// JWT认证中间件
function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: '请先登录' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.userId = decoded.userId;
    next();
  } catch (error) {
    return res.status(401).json({ error: '登录已过期，请重新登录' });
  }
}

// ========== 认证API ==========

// 注册
app.post('/api/register', async (req, res) => {
  const { username, email, password } = req.body;

  if (!username || !email || !password) {
    return res.status(400).json({ error: '请填写所有字段' });
  }

  if (password.length < 6) {
    return res.status(400).json({ error: '密码至少6个字符' });
  }

  try {
    const passwordHash = await bcrypt.hash(password, 10);

    const stmt = db.prepare('INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)');
    const result = stmt.run(username, email, passwordHash);

    const token = jwt.sign({ userId: result.lastInsertRowid }, JWT_SECRET, { expiresIn: '7d' });

    res.json({
      success: true,
      token,
      user: { id: result.lastInsertRowid, username, email }
    });
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT') {
      return res.status(400).json({ error: '用户名或邮箱已存在' });
    }
    res.status(500).json({ error: '注册失败，请稍后再试' });
  }
});

// 登录
app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: '请填写用户名和密码' });
  }

  try {
    const stmt = db.prepare('SELECT * FROM users WHERE username = ? OR email = ?');
    const user = stmt.get(username, username);

    if (!user) {
      return res.status(401).json({ error: '用户名或密码错误' });
    }

    const isValid = await bcrypt.compare(password, user.password_hash);
    if (!isValid) {
      return res.status(401).json({ error: '用户名或密码错误' });
    }

    const token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: '7d' });

    res.json({
      success: true,
      token,
      user: { id: user.id, username: user.username, email: user.email }
    });
  } catch (error) {
    res.status(500).json({ error: '登录失败，请稍后再试' });
  }
});

// 获取当前用户信息
app.get('/api/me', authMiddleware, (req, res) => {
  const stmt = db.prepare('SELECT id, username, email, created_at FROM users WHERE id = ?');
  const user = stmt.get(req.userId);

  if (!user) {
    return res.status(404).json({ error: '用户不存在' });
  }

  res.json({ user });
});

// ========== 对话历史API ==========

// 获取用户所有对话列表
app.get('/api/conversations', authMiddleware, (req, res) => {
  const stmt = db.prepare(`
    SELECT c.id, c.title, c.created_at, c.updated_at,
           (SELECT COUNT(*) FROM messages WHERE conversation_id = c.id) as message_count
    FROM conversations c
    WHERE c.user_id = ?
    ORDER BY c.updated_at DESC
  `);
  const conversations = stmt.all(req.userId);
  res.json({ conversations });
});

// 获取单个对话详情
app.get('/api/conversations/:id', authMiddleware, (req, res) => {
  const convStmt = db.prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?');
  const conversation = convStmt.get(req.params.id, req.userId);

  if (!conversation) {
    return res.status(404).json({ error: '对话不存在' });
  }

  const msgStmt = db.prepare('SELECT role, content, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at');
  const messages = msgStmt.all(req.params.id);

  res.json({ conversation, messages });
});

// 创建新对话
app.post('/api/conversations', authMiddleware, (req, res) => {
  const { title } = req.body;
  const stmt = db.prepare('INSERT INTO conversations (user_id, title) VALUES (?, ?)');
  const result = stmt.run(req.userId, title || '新对话');

  res.json({
    success: true,
    conversation: {
      id: result.lastInsertRowid,
      title: title || '新对话'
    }
  });
});

// 删除对话
app.delete('/api/conversations/:id', authMiddleware, (req, res) => {
  const stmt = db.prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?');
  const result = stmt.run(req.params.id, req.userId);

  if (result.changes === 0) {
    return res.status(404).json({ error: '对话不存在' });
  }

  res.json({ success: true });
});

// ========== 聊天API ==========

async function callXunfeiAPI(message, history) {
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
        ...history,
        { role: 'user', content: message }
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
  return data.choices?.[0]?.message?.content || '抱歉，我没有理解你的问题。';
}

app.post('/api/chat', authMiddleware, async (req, res) => {
  const { message, conversationId } = req.body;

  if (!message) {
    return res.status(400).json({ error: '请输入消息' });
  }

  try {
    let convId = conversationId;

    // 如果没有对话ID，创建新对话
    if (!convId) {
      const title = message.substring(0, 30) + (message.length > 30 ? '...' : '');
      const stmt = db.prepare('INSERT INTO conversations (user_id, title) VALUES (?, ?)');
      const result = stmt.run(req.userId, title);
      convId = result.lastInsertRowid;
    }

    // 验证对话属于当前用户
    const convStmt = db.prepare('SELECT id FROM conversations WHERE id = ? AND user_id = ?');
    const conv = convStmt.get(convId, req.userId);
    if (!conv) {
      return res.status(404).json({ error: '对话不存在' });
    }

    // 获取历史消息
    const msgStmt = db.prepare('SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY created_at');
    const messages = msgStmt.all(convId);

    // 保存用户消息
    const saveMsg = db.prepare('INSERT INTO messages (conversation_id, role, content) VALUES (?, ?, ?)');
    saveMsg.run(convId, 'user', message);

    // 调用AI API
    const history = messages.map(m => ({ role: m.role, content: m.content }));
    const reply = await callXunfeiAPI(message, history);

    // 保存AI回复
    saveMsg.run(convId, 'assistant', reply);

    // 更新对话时间
    db.prepare('UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(convId);

    res.json({
      reply,
      conversationId: convId,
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

// 清除对话（保留数据库记录，仅清除内存）
app.post('/api/clear', authMiddleware, (req, res) => {
  res.json({ success: true, message: '对话已清除' });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`聊天机器人服务器运行在 http://localhost:${PORT}`);
  console.log('已接入讯飞星辰AI API');
  console.log('数据库: SQLite');
});
