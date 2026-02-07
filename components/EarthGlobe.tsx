
import React from 'react';

interface EarthGlobeProps {
  isSpeaking: boolean;
  isActive: boolean;
}

const EarthGlobe: React.FC<EarthGlobeProps> = ({ isSpeaking, isActive }) => {
  return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden select-none">
      {/* Atmosphere Glow */}
      <div className={`absolute w-64 h-64 rounded-full transition-all duration-1000 blur-3xl ${
        isSpeaking ? 'bg-blue-500/20 scale-125' : isActive ? 'bg-blue-400/10 scale-100' : 'bg-transparent'
      }`} />
      
      {/* The Globe Sphere */}
      <div className={`relative w-48 h-48 rounded-full border border-blue-500/20 shadow-[0_0_50px_rgba(30,58,138,0.2)] overflow-hidden transition-transform duration-700 ${
        isSpeaking ? 'scale-110' : 'scale-100'
      }`}>
        {/* Holographic Mesh Effect */}
        <div className="absolute inset-0 opacity-20 bg-[radial-gradient(circle_at_center,_transparent_0%,_rgba(30,58,138,0.4)_100%)]" />
        
        {/* Rotating Continents (Simplified SVG Map) */}
        <div className="absolute inset-0 animate-globe-rotation flex" style={{ width: '200%' }}>
          <svg viewBox="0 0 1000 500" className="h-full w-1/2 fill-blue-400/40">
            <path d="M150,150 Q200,100 250,150 T350,150 T450,250 T350,350 T200,300 Z M600,100 Q650,50 700,100 T800,150 T850,250 T750,350 T650,300 Z M400,400 Q450,380 500,400 T550,450 T450,480 Z" />
          </svg>
          <svg viewBox="0 0 1000 500" className="h-full w-1/2 fill-blue-400/40">
            <path d="M150,150 Q200,100 250,150 T350,150 T450,250 T350,350 T200,300 Z M600,100 Q650,50 700,100 T800,150 T850,250 T750,350 T650,300 Z M400,400 Q450,380 500,400 T550,450 T450,480 Z" />
          </svg>
        </div>

        {/* Latitude/Longitude Lines */}
        <div className="absolute inset-0 opacity-10 pointer-events-none">
          {[...Array(6)].map((_, i) => (
            <div key={`lat-${i}`} className="absolute w-full h-[1px] bg-blue-400" style={{ top: `${(i + 1) * 14.2}%` }} />
          ))}
          {[...Array(6)].map((_, i) => (
            <div key={`lon-${i}`} className="absolute h-full w-[1px] bg-blue-400 left-1/2" style={{ transform: `rotate(${i * 30}deg)` }} />
          ))}
        </div>
      </div>
    </div>
  );
};

export default EarthGlobe;
