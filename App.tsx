
import React, { useState, useCallback, useRef, useEffect } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { RAJIBUL_SYSTEM_INSTRUCTION, MODEL_NAME } from './constants.ts';
import { ConnectionStatus, TranscriptionPart } from './types.ts';
import VoiceVisualizer from './components/VoiceVisualizer.tsx';
import EarthGlobe from './components/EarthGlobe.tsx';
import { supabase } from './lib/supabase.ts';

// PCM Encoding/Decoding Helpers
function decode(base64: string) {
  try {
    const binaryString = atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
  } catch (e) {
    console.error("Audio decode error:", e);
    return new Uint8Array(0);
  }
}

function encode(bytes: Uint8Array) {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

const App: React.FC = () => {
  const [status, setStatus] = useState<ConnectionStatus>(ConnectionStatus.DISCONNECTED);
  const [history, setHistory] = useState<TranscriptionPart[]>([]);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [textInput, setTextInput] = useState('');
  const [isGeneratingText, setIsGeneratingText] = useState(false);

  const inputAudioContextRef = useRef<AudioContext | null>(null);
  const outputAudioContextRef = useRef<AudioContext | null>(null);
  const inputAnalyserRef = useRef<AnalyserNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);
  const sessionPromiseRef = useRef<Promise<any> | null>(null);
  const transcriptionRef = useRef({ input: '', output: '' });
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function fetchHistory() {
      try {
        const { data, error: sbError } = await supabase
          .from('messages')
          .select('*')
          .order('created_at', { ascending: true });

        if (sbError) throw sbError;
        if (data) setHistory(data.map((m: any) => ({ role: m.role, text: m.text })));
      } catch (err) {
        console.error('Supabase fetch failed:', err);
      } finally {
        setIsLoadingHistory(false);
      }
    }
    fetchHistory();
  }, []);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [history]);

  const saveToSupabase = async (role: 'user' | 'assistant', text: string) => {
    if (!text.trim()) return;
    try {
      await supabase.from('messages').insert([{ role, text, created_at: new Date().toISOString() }]);
    } catch (err) {
      console.error('Supabase save error:', err);
    }
  };

  const stopSession = useCallback(() => {
    setStatus(ConnectionStatus.DISCONNECTED);
    setIsSpeaking(false);
    
    if (inputAudioContextRef.current) {
      inputAudioContextRef.current.close().catch(() => {});
      inputAudioContextRef.current = null;
    }
    if (outputAudioContextRef.current) {
      outputAudioContextRef.current.close().catch(() => {});
      outputAudioContextRef.current = null;
    }

    activeSourcesRef.current.forEach(source => { try { source.stop(); } catch(e) {} });
    activeSourcesRef.current.clear();
    sessionPromiseRef.current = null;
  }, []);

  const handleSendText = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!textInput.trim() || isGeneratingText) return;

    const userMessage = textInput.trim();
    setTextInput('');
    setIsGeneratingText(true);

    setHistory(prev => [...prev, { role: 'user', text: userMessage }]);
    await saveToSupabase('user', userMessage);

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: userMessage,
        config: {
          systemInstruction: RAJIBUL_SYSTEM_INSTRUCTION,
        },
      });

      const aiResponse = response.text || "No response generated.";
      setHistory(prev => [...prev, { role: 'assistant', text: aiResponse }]);
      await saveToSupabase('assistant', aiResponse);
    } catch (err) {
      console.error("Text chat error:", err);
      setError("Text generation failed. Please try again.");
    } finally {
      setIsGeneratingText(false);
    }
  };

  const startSession = useCallback(async () => {
    try {
      setError(null);

      const aistudio = (window as any).aistudio;
      if (!process.env.API_KEY && aistudio && typeof aistudio.hasSelectedApiKey === 'function') {
        const hasKey = await aistudio.hasSelectedApiKey();
        if (!hasKey) {
          await aistudio.openSelectKey();
        }
      }

      setStatus(ConnectionStatus.CONNECTING);
      
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      
      inputAudioContextRef.current = new AudioCtx({ sampleRate: 16000 });
      outputAudioContextRef.current = new AudioCtx({ sampleRate: 24000 });
      
      inputAnalyserRef.current = inputAudioContextRef.current.createAnalyser();
      outputAnalyserRef.current = outputAudioContextRef.current.createAnalyser();
      inputAnalyserRef.current.fftSize = 128;
      outputAnalyserRef.current.fftSize = 128;

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      const sessionPromise = ai.live.connect({
        model: MODEL_NAME,
        callbacks: {
          onopen: () => {
            setStatus(ConnectionStatus.CONNECTED);
            const source = inputAudioContextRef.current!.createMediaStreamSource(stream);
            const scriptProcessor = inputAudioContextRef.current!.createScriptProcessor(2048, 1, 1);
            
            scriptProcessor.onaudioprocess = (event) => {
              const inputData = event.inputBuffer.getChannelData(0);
              const int16 = new Int16Array(inputData.length);
              for (let i = 0; i < inputData.length; i++) {
                int16[i] = inputData[i] * 32768;
              }
              const pcmBlob = {
                data: encode(new Uint8Array(int16.buffer)),
                mimeType: 'audio/pcm;rate=16000',
              };
              sessionPromise.then(s => s.sendRealtimeInput({ media: pcmBlob }));
            };

            source.connect(inputAnalyserRef.current!);
            inputAnalyserRef.current!.connect(scriptProcessor);
            scriptProcessor.connect(inputAudioContextRef.current!.destination);
          },
          onmessage: async (message: LiveServerMessage) => {
            const audioData = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
            if (audioData && outputAudioContextRef.current) {
              setIsSpeaking(true);
              nextStartTimeRef.current = Math.max(nextStartTimeRef.current, outputAudioContextRef.current.currentTime);
              const buffer = await decodeAudioData(decode(audioData), outputAudioContextRef.current, 24000, 1);
              const source = outputAudioContextRef.current.createBufferSource();
              source.buffer = buffer;
              source.connect(outputAnalyserRef.current!);
              outputAnalyserRef.current!.connect(outputAudioContextRef.current.destination);
              source.onended = () => {
                activeSourcesRef.current.delete(source);
                if (activeSourcesRef.current.size === 0) setIsSpeaking(false);
              };
              source.start(nextStartTimeRef.current);
              nextStartTimeRef.current += buffer.duration;
              activeSourcesRef.current.add(source);
            }

            if (message.serverContent?.inputTranscription) transcriptionRef.current.input += message.serverContent.inputTranscription.text;
            if (message.serverContent?.outputTranscription) transcriptionRef.current.output += message.serverContent.outputTranscription.text;

            if (message.serverContent?.turnComplete) {
              const uInput = transcriptionRef.current.input;
              const aOutput = transcriptionRef.current.output;
              if (uInput || aOutput) {
                setHistory(prev => [...prev, { role: 'user', text: uInput }, { role: 'assistant', text: aOutput }]);
                if (uInput) saveToSupabase('user', uInput);
                if (aOutput) saveToSupabase('assistant', aOutput);
              }
              transcriptionRef.current = { input: '', output: '' };
            }

            if (message.serverContent?.interrupted) {
              activeSourcesRef.current.forEach(s => { try { s.stop(); } catch(e) {} });
              activeSourcesRef.current.clear();
              nextStartTimeRef.current = 0;
              setIsSpeaking(false);
            }
          },
          onerror: (e: any) => {
            console.error('Session error:', e);
            const msg = e.message || "";
            if (msg.includes("Requested entity was not found")) {
               setError('অৰ্থনৈতিক অনুমতি প্ৰয়োজন: Paid Project Required.');
               if (aistudio) aistudio.openSelectKey();
            } else {
               setError('সংযোগ বিচ্ছিন্ন হৈছে। পুনঃসংযোগৰ চেষ্টা কৰক।');
            }
            stopSession();
          },
          onclose: () => stopSession(),
        },
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction: RAJIBUL_SYSTEM_INSTRUCTION,
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } } },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
      });
      sessionPromiseRef.current = sessionPromise;
    } catch (err: any) {
      console.error('Initialization error:', err);
      setError('প্ৰণালী বিফল হৈছে। Refresh and retry.');
      setStatus(ConnectionStatus.DISCONNECTED);
    }
  }, [stopSession]);

  return (
    <div className="min-h-screen physics-bg flex flex-col md:flex-row p-2 md:p-8 gap-4 md:gap-8 overflow-hidden">
      {/* Primary Interaction Area */}
      <div className="flex-1 flex flex-col items-center justify-between bg-gray-900/40 rounded-3xl border border-gray-800 p-6 md:p-8 backdrop-blur-md shadow-2xl overflow-hidden min-h-[500px] md:min-h-0">
        <div className="text-center space-y-0.5 relative z-10">
          <h1 className="text-3xl md:text-4xl font-black bg-clip-text text-transparent bg-gradient-to-r from-blue-400 via-indigo-400 to-blue-600 font-mono tracking-tighter uppercase">AI Voice</h1>
          <div className="text-[12px] font-bold text-blue-400/80 tracking-[0.4em] uppercase -mt-1 pb-2">Rajibul</div>
          
          <div className="flex flex-col gap-1 items-center justify-center">
            <span className="text-[10px] text-gray-500 font-bold uppercase tracking-widest px-2 py-0.5 bg-white/5 rounded">Ultra-Intelligent Assam Specialist</span>
          </div>
        </div>

        <div className="w-full flex-1 flex items-center justify-center relative">
          <EarthGlobe isActive={status === ConnectionStatus.CONNECTED} isSpeaking={isSpeaking} />
          <VoiceVisualizer
            isActive={status === ConnectionStatus.CONNECTED}
            isSpeaking={isSpeaking}
            analyser={(isSpeaking ? outputAnalyserRef.current : inputAnalyserRef.current) || undefined}
          />
        </div>

        <div className="w-full max-sm-px-4 max-w-sm space-y-4 relative z-10">
          {error && (
            <div className="bg-red-900/30 border border-red-800/50 text-red-200 text-[10px] md:text-xs p-3 rounded-xl text-center backdrop-blur-sm animate-in fade-in slide-in-from-bottom-2">
              {error}
            </div>
          )}
          
          <div className="flex flex-col gap-3">
            {status === ConnectionStatus.DISCONNECTED ? (
              <button 
                onClick={startSession} 
                className="w-full py-4 bg-blue-600 hover:bg-blue-500 active:scale-95 text-white font-bold rounded-2xl shadow-[0_0_20px_rgba(37,99,235,0.3)] transition-all flex items-center justify-center gap-3 text-sm md:text-base"
              >
                <div className="w-2 h-2 rounded-full bg-white animate-pulse" />
                সংযোগ আৰম্ভ কৰক (Connect Voice)
              </button>
            ) : (
              <button 
                onClick={stopSession} 
                className="w-full py-4 bg-red-600/10 hover:bg-red-600/20 active:scale-95 text-red-400 border border-red-600/30 font-bold rounded-2xl transition-all flex items-center justify-center gap-3 text-sm md:text-base"
              >
                <div className="w-2 h-2 rounded-full bg-red-500" />
                Stop Voice
              </button>
            )}
            
            {status === ConnectionStatus.CONNECTING && (
              <p className="text-blue-400 text-[10px] font-bold text-center uppercase tracking-widest animate-pulse">
                Establishing Quantum Link...
              </p>
            )}
          </div>
        </div>

        <div className="w-full mt-6 space-y-3 relative z-10">
           <div className="grid grid-cols-4 gap-2">
              {['অস', 'বাংলা', 'हिंदी', 'ENG'].map((lang) => (
                <div key={lang} className={`bg-white/5 border border-white/10 p-2 rounded-lg text-center transition-all ${lang === 'অস' ? 'ring-2 ring-blue-500 bg-blue-500/10' : ''}`}>
                  <span className={`text-[10px] font-bold ${lang === 'অস' ? 'text-blue-400' : 'text-blue-300/60'}`}>{lang}</span>
                </div>
              ))}
           </div>
        </div>
      </div>

      {/* Logs Sidebar / Chat Facility */}
      <div className="w-full md:w-[420px] h-[400px] md:h-auto flex flex-col bg-gray-900/60 rounded-3xl border border-gray-800 backdrop-blur-xl overflow-hidden shadow-2xl relative z-20">
        <div className="px-5 py-4 border-b border-gray-800 flex items-center justify-between bg-black/20">
          <div className="flex items-center gap-2">
            <div className="w-1.5 h-4 bg-blue-500 rounded-full" />
            <h2 className="text-[11px] font-black text-gray-300 uppercase tracking-[0.2em]">Response Stream</h2>
          </div>
          <div className={`px-2 py-0.5 rounded-full text-[8px] font-black uppercase ${status === ConnectionStatus.CONNECTED || isGeneratingText ? 'bg-green-500/20 text-green-400' : 'bg-gray-800 text-gray-500'}`}>
            {status === ConnectionStatus.CONNECTED || isGeneratingText ? 'Active' : 'Standby'}
          </div>
        </div>
        
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-5 space-y-4 scrollbar-hide">
          {isLoadingHistory ? (
            <div className="h-full flex items-center justify-center">
              <div className="w-5 h-5 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
            </div>
          ) : history.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-8">
              <p className="text-[9px] text-gray-700 font-mono italic">"Speak or type to explore Assam..."</p>
            </div>
          ) : (
            history.map((msg, i) => (
              <div key={i} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div className={`max-w-[85%] px-4 py-3 rounded-2xl text-[13px] leading-relaxed shadow-sm ${
                  msg.role === 'user' 
                    ? 'bg-blue-600/20 text-blue-100 border border-blue-500/30 rounded-tr-none' 
                    : 'bg-gray-800/60 text-gray-200 border border-gray-700/50 rounded-tl-none'
                }`}>
                  {msg.text}
                </div>
              </div>
            ))
          )}
          {isGeneratingText && (
            <div className="flex flex-col items-start animate-pulse">
              <div className="bg-gray-800/40 px-4 py-3 rounded-2xl text-[13px] text-gray-400 border border-gray-700/30">
                Thinking...
              </div>
            </div>
          )}
        </div>

        {/* Text Chat Input */}
        <form onSubmit={handleSendText} className="p-4 bg-black/40 border-t border-gray-800 flex gap-2">
          <input 
            type="text" 
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder="Type your message..."
            className="flex-1 bg-gray-900/50 border border-gray-700 rounded-xl px-4 py-2 text-sm text-gray-200 focus:outline-none focus:ring-1 focus:ring-blue-500 placeholder-gray-600 transition-all"
            disabled={isGeneratingText}
          />
          <button 
            type="submit"
            disabled={!textInput.trim() || isGeneratingText}
            className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:hover:bg-blue-600 p-2 rounded-xl transition-all aspect-square flex items-center justify-center"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-white">
              <line x1="22" y1="2" x2="11" y2="13"></line>
              <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
            </svg>
          </button>
        </form>
      </div>
    </div>
  );
};

export default App;
