
import React, { useEffect, useRef } from 'react';

interface VoiceVisualizerProps {
  isActive: boolean;
  isSpeaking: boolean;
  analyser?: AnalyserNode;
}

const VoiceVisualizer: React.FC<VoiceVisualizerProps> = ({ isActive, isSpeaking, analyser }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!canvasRef.current || !analyser) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const draw = () => {
      animationRef.current = requestAnimationFrame(draw);
      analyser.getByteFrequencyData(dataArray);

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const centerX = canvas.width / 2;
      const centerY = canvas.height / 2;
      const radius = canvas.width * 0.2; // Scalable radius

      // Outer glow
      const gradient = ctx.createRadialGradient(centerX, centerY, radius * 0.5, centerX, centerY, radius * 2.5);
      if (isSpeaking) {
        gradient.addColorStop(0, 'rgba(59, 130, 246, 0.3)');
        gradient.addColorStop(1, 'rgba(59, 130, 246, 0)');
      } else if (isActive) {
        gradient.addColorStop(0, 'rgba(34, 197, 94, 0.15)');
        gradient.addColorStop(1, 'rgba(34, 197, 94, 0)');
      } else {
        gradient.addColorStop(0, 'rgba(107, 114, 128, 0.1)');
        gradient.addColorStop(1, 'rgba(107, 114, 128, 0)');
      }

      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Bars in a circle
      const barCount = 48; // Fewer bars for cleaner mobile look
      const step = (Math.PI * 2) / barCount;

      for (let i = 0; i < barCount; i++) {
        const value = dataArray[i % (bufferLength / 2)];
        const barHeight = (value / 255) * (canvas.width * 0.25) * (isActive ? 1 : 0.05);
        const angle = i * step;

        const x1 = centerX + Math.cos(angle) * radius;
        const y1 = centerY + Math.sin(angle) * radius;
        const x2 = centerX + Math.cos(angle) * (radius + barHeight);
        const y2 = centerY + Math.sin(angle) * (radius + barHeight);

        ctx.beginPath();
        ctx.strokeStyle = isSpeaking ? '#60a5fa' : isActive ? '#4ade80' : '#374151';
        ctx.lineWidth = canvas.width * 0.01;
        ctx.lineCap = 'round';
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // Center Core
      ctx.beginPath();
      ctx.arc(centerX, centerY, radius * 0.8, 0, Math.PI * 2);
      ctx.fillStyle = isSpeaking ? '#1e40af' : isActive ? '#166534' : '#111827';
      ctx.fill();
      
      // Subtle pulse
      if (isActive) {
        const pulse = Math.sin(Date.now() / 200) * 5;
        ctx.beginPath();
        ctx.arc(centerX, centerY, (radius * 0.8) + pulse, 0, Math.PI * 2);
        ctx.strokeStyle = isSpeaking ? 'rgba(96, 165, 250, 0.5)' : 'rgba(74, 222, 128, 0.5)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    };

    draw();

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [isActive, isSpeaking, analyser]);

  return (
    <div className="relative flex items-center justify-center w-full max-w-[280px] sm:max-w-md aspect-square mx-auto">
      <canvas
        ref={canvasRef}
        width={400}
        height={400}
        className="w-full h-full"
      />
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <span className={`text-[10px] tracking-[0.2em] font-bold uppercase transition-all duration-500 ${isActive ? 'text-blue-400 animate-pulse' : 'text-gray-600'}`}>
          {isSpeaking ? 'Responding' : isActive ? 'Listening' : 'System Standby'}
        </span>
      </div>
    </div>
  );
};

export default VoiceVisualizer;
