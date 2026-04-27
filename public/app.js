const { useState, useRef, useEffect } = React;

function ChatApp() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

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
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: userMessage })
      });

      const data = await response.json();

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

  const clearChat = async () => {
    await fetch('/api/clear', { method: 'POST' });
    setMessages([]);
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

  return (
    <div className="chat-container">
      <div className="chat-header">
        <h1>🤖 AI 智能助手</h1>
        <p>Powered by 讯飞星辰</p>
      </div>

      <div className="chat-messages">
        {messages.length === 0 && (
          <div className="welcome-message">
            <h2>你好！</h2>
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

      <button className="clear-btn" onClick={clearChat}>
        清除对话
      </button>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<ChatApp />);