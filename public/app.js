const { useState, useRef, useEffect } = React;

function ChatApp() {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('token'));
  const [showAuth, setShowAuth] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({ username: '', email: '', password: '' });
  const [authError, setAuthError] = useState('');

  const [conversations, setConversations] = useState([]);
  const [currentConvId, setCurrentConvId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [showSidebar, setShowSidebar] = useState(false);

  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // 检查登录状态
  useEffect(() => {
    if (token) {
      fetch('/api/me', {
        headers: { Authorization: `Bearer ${token}` }
      })
        .then(res => res.json())
        .then(data => {
          if (data.user) {
            setUser(data.user);
            loadConversations();
          } else {
            localStorage.removeItem('token');
            setToken(null);
          }
        })
        .catch(() => {
          localStorage.removeItem('token');
          setToken(null);
        });
    }
  }, [token]);

  const loadConversations = async () => {
    try {
      const res = await fetch('/api/conversations', {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      setConversations(data.conversations || []);
    } catch (error) {
      console.error('加载对话列表失败:', error);
    }
  };

  const loadConversation = async (convId) => {
    try {
      const res = await fetch(`/api/conversations/${convId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.messages) {
        setMessages(data.messages.map(m => ({
          type: m.role === 'user' ? 'user' : 'bot',
          content: m.content,
          time: new Date(m.created_at)
        })));
        setCurrentConvId(convId);
        setShowSidebar(false);
      }
    } catch (error) {
      console.error('加载对话失败:', error);
    }
  };

  const startNewConversation = () => {
    setMessages([]);
    setCurrentConvId(null);
    setShowSidebar(false);
  };

  const deleteConversation = async (convId) => {
    try {
      await fetch(`/api/conversations/${convId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      loadConversations();
      if (currentConvId === convId) {
        startNewConversation();
      }
    } catch (error) {
      console.error('删除对话失败:', error);
    }
  };

  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthError('');

    const endpoint = authMode === 'login' ? '/api/login' : '/api/register';
    const body = authMode === 'login'
      ? { username: authForm.username, password: authForm.password }
      : authForm;

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json();

      if (data.success) {
        localStorage.setItem('token', data.token);
        setToken(data.token);
        setUser(data.user);
        setShowAuth(false);
        setAuthForm({ username: '', email: '', password: '' });
        loadConversations();
      } else {
        setAuthError(data.error);
      }
    } catch (error) {
      setAuthError('网络错误，请稍后再试');
    }
  };

  const logout = () => {
    localStorage.removeItem('token');
    setToken(null);
    setUser(null);
    setConversations([]);
    setMessages([]);
    setCurrentConvId(null);
  };

  const sendMessage = async () => {
    if (!input.trim() || isTyping) return;

    const userMessage = input.trim();
    setInput('');

    setMessages(prev => [...prev, {
      type: 'user',
      content: userMessage,
      time: new Date()
    }]);

    setIsTyping(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          message: userMessage,
          conversationId: currentConvId
        })
      });

      const data = await response.json();

      if (data.conversationId && !currentConvId) {
        setCurrentConvId(data.conversationId);
        loadConversations();
      }

      setMessages(prev => [...prev, {
        type: 'bot',
        content: data.reply || data.error,
        time: new Date()
      }]);
    } catch (error) {
      setMessages(prev => [...prev, {
        type: 'bot',
        content: '抱歉，出现了错误，请稍后再试。',
        time: new Date()
      }]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const formatTime = (date) => {
    return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  };

  const formatDate = (dateStr) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
  };

  // 未登录状态
  if (!user && !showAuth) {
    return (
      <div className="welcome-screen">
        <div className="welcome-box">
          <h1>🤖 AI 智能助手</h1>
          <p>Powered by 讯飞星辰</p>
          <div className="welcome-actions">
            <button className="auth-btn primary" onClick={() => { setShowAuth(true); setAuthMode('login'); }}>
              登录
            </button>
            <button className="auth-btn" onClick={() => { setShowAuth(true); setAuthMode('register'); }}>
              注册
            </button>
          </div>
          <p className="welcome-tip">登录后可保存对话历史</p>
        </div>
      </div>
    );
  }

  // 登录/注册表单
  if (!user && showAuth) {
    return (
      <div className="auth-screen">
        <div className="auth-box">
          <h2>{authMode === 'login' ? '登录' : '注册'}</h2>
          <form onSubmit={handleAuth}>
            <input
              type="text"
              placeholder="用户名"
              value={authForm.username}
              onChange={(e) => setAuthForm({ ...authForm, username: e.target.value })}
              required
            />
            {authMode === 'register' && (
              <input
                type="email"
                placeholder="邮箱"
                value={authForm.email}
                onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                required
              />
            )}
            <input
              type="password"
              placeholder="密码"
              value={authForm.password}
              onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
              required
            />
            {authError && <div className="auth-error">{authError}</div>}
            <button type="submit" className="auth-btn primary">
              {authMode === 'login' ? '登录' : '注册'}
            </button>
          </form>
          <div className="auth-switch">
            {authMode === 'login' ? (
              <span>没有账号？<a onClick={() => setAuthMode('register')}>注册</a></span>
            ) : (
              <span>已有账号？<a onClick={() => setAuthMode('login')}>登录</a></span>
            )}
          </div>
          <button className="auth-back" onClick={() => setShowAuth(false)}>返回</button>
        </div>
      </div>
    );
  }

  // 主聊天界面
  return (
    <div className="chat-wrapper">
      {/* 侧边栏 */}
      <div className={`sidebar ${showSidebar ? 'open' : ''}`}>
        <div className="sidebar-header">
          <h3>对话历史</h3>
          <button className="new-chat-btn" onClick={startNewConversation}>+ 新对话</button>
        </div>
        <div className="sidebar-content">
          {conversations.length === 0 ? (
            <div className="no-conversations">暂无对话记录</div>
          ) : (
            conversations.map(conv => (
              <div
                key={conv.id}
                className={`conv-item ${currentConvId === conv.id ? 'active' : ''}`}
                onClick={() => loadConversation(conv.id)}
              >
                <div className="conv-title">{conv.title}</div>
                <div className="conv-meta">{formatDate(conv.updated_at)} · {conv.message_count}条</div>
                <button
                  className="conv-delete"
                  onClick={(e) => { e.stopPropagation(); deleteConversation(conv.id); }}
                >×</button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* 主聊天区 */}
      <div className="chat-container">
        <div className="chat-header">
          <button className="menu-btn" onClick={() => setShowSidebar(!showSidebar)}>
            ☰
          </button>
          <h1>🤖 AI 智能助手</h1>
          <div className="user-info">
            <span>{user.username}</span>
            <button className="logout-btn" onClick={logout}>退出</button>
          </div>
        </div>

        <div className="chat-messages">
          {messages.length === 0 && (
            <div className="welcome-message">
              <h2>你好，{user.username}！</h2>
              <p>我是AI智能助手，可以回答你的各种问题。</p>
              <p style={{marginTop: '10px', fontSize: '0.85rem'}}>开始对话吧！</p>
            </div>
          )}

          {messages.map((msg, index) => (
            <div key={index} className={`message ${msg.type}`}>
              <div className="message-content">{msg.content}</div>
              <div className="message-time">{formatTime(msg.time)}</div>
            </div>
          ))}

          {isTyping && (
            <div className="message bot">
              <div className="typing-indicator">
                <span></span>
                <span></span>
                <span></span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        <div className="chat-input">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyPress={handleKeyPress}
            placeholder="输入消息..."
            disabled={isTyping}
          />
          <button onClick={sendMessage} disabled={isTyping || !input.trim()}>
            发送
          </button>
        </div>
      </div>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<ChatApp />);