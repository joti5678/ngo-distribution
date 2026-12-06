'use client';

import React, { useEffect, useState } from 'react';
import { Icons } from './Icons';

export default function AiChatbox() {
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [userRole, setUserRole] = useState<string>('User');
  const [messages, setMessages] = useState<{ sender: 'ai' | 'user'; text: string }[]>([]);

  useEffect(() => {
    let detectedRole = 'User';
    try {
      const raw = localStorage.getItem('user_session');
      if (raw) {
        const parsed = JSON.parse(raw);
        detectedRole =
          parsed?.user_roles?.role_name || parsed?.role_name || parsed?.role || 'User';
      }
    } catch {
      // ignore storage errors
    }
    setUserRole(detectedRole);
    setMessages([
      {
        sender: 'ai',
        text: `Hello! I am your AI Assistant. You are signed in as ${detectedRole}. You can ask me about reports, inventory summaries, or export formats. How can I assist you today?`,
      },
    ]);
  }, []);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;

    const currentInput = input;
    setMessages((prev) => [...prev, { sender: 'user', text: currentInput }]);
    setInput('');

    setTimeout(() => {
      const lowerInput = currentInput.toLowerCase();
      let aiResponse =
        'I have received your query. Please use the Reporting or Dashboard modules to view live filtered data.';

      if (
        lowerInput.includes('delete') ||
        lowerInput.includes('update') ||
        lowerInput.includes('edit') ||
        lowerInput.includes('remove')
      ) {
        aiResponse =
          '⚠️ Action Restricted: I am a read-only analytics assistant. I cannot delete, modify, or update any system records.';
      } else if (
        lowerInput.includes('export') ||
        lowerInput.includes('pdf') ||
        lowerInput.includes('excel')
      ) {
        aiResponse =
          '📊 You can export styled Excel (.xlsx) and PDF reports directly from the Warehouse, Distribution, and Reporting pages.';
      }

      setMessages((prev) => [...prev, { sender: 'ai', text: aiResponse }]);
    }, 600);
  };

  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end">
      {isOpen && (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-80 sm:w-96 mb-4 overflow-hidden flex flex-col h-[450px] transition-all animate-in slide-in-from-bottom-5">
          <div className="bg-gradient-to-r from-slate-900 via-indigo-900 to-cyan-700 p-4 flex justify-between items-center text-white shadow-md">
            <div className="flex items-center space-x-2.5">
              <Icons.Bot />
              <div>
                <h3 className="font-black text-sm">Smart AI Assistant</h3>
                <p className="text-[10px] text-cyan-200 font-semibold">Role: {userRole}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-white/80 hover:text-white transition-colors cursor-pointer"
            >
              <Icons.Close />
            </button>
          </div>

          <div className="flex-1 p-4 overflow-y-auto bg-slate-50 space-y-3 custom-scrollbar">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] p-3 text-xs sm:text-sm font-medium shadow-xs ${
                    msg.sender === 'user'
                      ? 'bg-indigo-600 text-white rounded-2xl rounded-br-none'
                      : 'bg-white border border-slate-200 text-slate-700 rounded-2xl rounded-bl-none'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))}
          </div>

          <div className="p-3 bg-white border-t border-slate-200">
            <form onSubmit={handleSend} className="flex space-x-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask me anything..."
                className="flex-1 px-3.5 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs sm:text-sm font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all"
              />
              <button
                type="submit"
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs sm:text-sm font-bold transition-colors shadow-xs cursor-pointer"
              >
                Send
              </button>
            </form>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`${
          isOpen
            ? 'bg-rose-500 hover:bg-rose-600'
            : 'bg-gradient-to-r from-indigo-600 to-cyan-600 hover:shadow-lg hover:shadow-indigo-500/40'
        } text-white p-4 rounded-full shadow-lg transition-all duration-300 transform hover:scale-105 flex items-center justify-center cursor-pointer`}
      >
        {isOpen ? <Icons.Close /> : <Icons.Bot />}
      </button>
    </div>
  );
}