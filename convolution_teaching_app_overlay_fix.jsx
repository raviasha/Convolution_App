import React, { useState, useEffect, useRef } from "react";

export default function ConvolutionTeachingApp() {
  const [imageData, setImageData] = useState(null);
  const [logs, setLogs] = useState([]);
  const [gridSize, setGridSize] = useState(8);
  const [kernel, setKernel] = useState([[0,0,0],[0,1,0],[0,0,0]]);
  const [mode, setMode] = useState("custom");
  const [autoPlay, setAutoPlay] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [grayData, setGrayData] = useState(null);
  const [processedImage, setProcessedImage] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [showDocs, setShowDocs] = useState(false);

  const canvasRef = useRef(null);
  const workRef = useRef(null);
  const baseInImageRef = useRef(null); // snapshot of the input canvas to avoid overlay accumulation

  function ensureCanvasPixelSize(c){
    const rect = c.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (c.width !== w || c.height !== h){
      c.width = w;
      c.height = h;
    }
    return c.getContext('2d');
  }

  function addLog(msg) {
    console.log(msg);
    setLogs((prev) => [...prev, msg]);
  }

  function handleImageUpload(e) {
    const file = e.target.files[0];
    if (!file) return;
    addLog(`Selected file: ${file.name}, type=${file.type}, size=${file.size}`);

    const reader = new FileReader();
    reader.onloadend = () => {
      addLog(`FileReader finished, base64 length=${reader.result.length}`);
      setImageData(reader.result);
    };
    reader.onerror = (err) => {
      addLog(`FileReader error: ${err}`);
    };
    reader.readAsDataURL(file);
  }

  function reset() {
    setKernel([[0,0,0],[0,1,0],[0,0,0]]);
    setMode("custom");
    setStepIndex(0);
    setAutoPlay(false);
    setGrayData(null);
    setProcessedImage(null);
    baseInImageRef.current = null;
    // Reset processed image
    setProcessedImage(null);
    const ctxIn = canvasRef.current?.getContext("2d");
    if (ctxIn && canvasRef.current) {
      ctxIn.clearRect(0,0,canvasRef.current.width, canvasRef.current.height);
      // Reset canvas size
      canvasRef.current.width = 384;
      canvasRef.current.height = 384;
    }
    addLog("Reset application state");
  }

  const presets = {
    sharpen: [[0,-1,0],[-1,5,-1],[0,-1,0]],
    blur: [[1,1,1],[1,1,1],[1,1,1]],
    emboss: [[-2,-1,0],[-1,1,1],[0,1,2]]
  };

  const kernelDocs = {
    sharpen: {
      matrix: [[0,-1,0],[-1,5,-1],[0,-1,0]],
      normalized: [[0,-0.2,0],[-0.2,1,-0.2],[0,-0.2,0]],
      analogy: "🔍 The Detective's Magnifying Glass",
      explanation: "Think of sharpening like using a magnifying glass to examine fine details. The kernel works like a detective who notices when things are different from their surroundings.",
      howItWorks: "The center weight (5) amplifies the current pixel, while the surrounding negative weights (-1) subtract the neighboring pixels. This creates contrast at edges where pixel values change rapidly, making edges appear sharper and more defined.",
      visualAnalogy: "Imagine you're at a party trying to hear one person speak. You turn up your ears to that person (+5) while trying to ignore the background chatter (-1 from all sides). The result? You hear that person more clearly!"
    },
    blur: {
      matrix: [[1,1,1],[1,1,1],[1,1,1]],
      normalized: [[0.11,0.11,0.11],[0.11,0.11,0.11],[0.11,0.11,0.11]],
      analogy: "🌫️ The Friendly Neighborhood Average",
      explanation: "Blurring is like asking your neighbors for advice and taking the average opinion. Every pixel becomes more like its neighbors, creating a smooth, averaged result.",
      howItWorks: "All weights are equal (1), so each pixel becomes the average of itself and its 8 neighbors. This smooths out sharp transitions and reduces noise, creating a soft, blurred effect.",
      visualAnalogy: "Picture a group of friends standing in a circle. Instead of each person keeping their own opinion, everyone adopts the average opinion of the group. Extreme views get moderated, and everyone becomes more similar - that's blur!"
    },
    emboss: {
      matrix: [[-2,-1,0],[-1,1,1],[0,1,2]],
      normalized: [[-2,-1,0],[-1,1,1],[0,1,2]],
      analogy: "🏔️ The Shadow Sculptor",
      explanation: "Embossing creates a 3D effect by highlighting edges as if light is shining from one direction, casting shadows on the opposite side.",
      howItWorks: "The kernel has strong negative weights on the top-left (-2, -1) and positive weights on the bottom-right (1, 2). This creates a directional difference that simulates light coming from the top-left, making edges appear raised or carved.",
      visualAnalogy: "Imagine you're making a rubbing of a coin with a pencil. You press the paper against the raised parts and shade around them. The high parts catch light (positive values) while the low parts stay dark (negative values), creating a 3D appearance!"
    }
  };

  function selectPreset(name){
    let k = presets[name];
    if (!k) return;
    let sum = k.flat().reduce((a,b)=>a+b,0);
    if(sum===0) sum=1;
    let norm = k.map(r=>r.map(v=>v/sum));
    setKernel(norm);
    setMode(name);
    setStepIndex(0);
    addLog(`Kernel set to preset: ${name}`);
  }

  function handleKernelChange(i,j,val){
    let newK = kernel.map(r=>[...r]);
    newK[i][j] = parseFloat(val);
    setKernel(newK);
    setMode("custom");
    setStepIndex(0);
  }

  function loadGrayscale(){
    if(!canvasRef.current || !imageData) return;
    const ctx = canvasRef.current.getContext("2d");
    const img = new Image();
    img.src = imageData;
    img.onload = ()=>{
      const size = gridSize;
      const displaySize = 384; // Fixed display size for better visibility
      canvasRef.current.width = displaySize;
      canvasRef.current.height = displaySize;
      
      // Turn off image smoothing for pixelated effect
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, displaySize, displaySize);
      
      // For processing, we need to get the pixel data at the actual grid size
      // Create a temporary canvas at grid size for pixel extraction
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = size;
      tempCanvas.height = size;
      const tempCtx = tempCanvas.getContext('2d');
      tempCtx.drawImage(img, 0, 0, size, size);
      
      // take a snapshot for restoration (at display size)
      baseInImageRef.current = ctx.getImageData(0, 0, displaySize, displaySize);

      let pixels = tempCtx.getImageData(0, 0, size, size);
      let gray = [];
      for(let y=0;y<size;y++){
        gray[y] = [];
        for(let x=0;x<size;x++){
          let idx = (y*size+x)*4;
          let r=pixels.data[idx], g=pixels.data[idx+1], b=pixels.data[idx+2];
          let v=Math.round(0.299*r+0.587*g+0.114*b);
          gray[y][x]=v;
        }
      }
      setGrayData(gray);
      addLog("Generated grayscale pixel matrix");
    };
  }

  function stepConvolution(){
    if(!grayData) return;
    const size = gridSize;

    if (!workRef.current) workRef.current = document.createElement('canvas');
    const work = workRef.current;
    if (stepIndex === 0){
      work.width = size;
      work.height = size;
    }
    const wctx = work.getContext('2d');

    let outImg;
    if (stepIndex === 0) {
      // Initialize with a white background
      wctx.fillStyle = 'white';
      wctx.fillRect(0, 0, size, size);
      outImg = wctx.getImageData(0, 0, size, size);
    } else {
      outImg = wctx.getImageData(0, 0, size, size);
    }

    const kSize = kernel.length;
    const offset = Math.floor(kSize/2);

    const totalSteps = (size - 2*offset) * (size - 2*offset);
    if(stepIndex >= totalSteps){
      setAutoPlay(false);
      // Create a scaled-up version for display
      const displayCanvas = document.createElement('canvas');
      const displaySize = 384;
      displayCanvas.width = displaySize;
      displayCanvas.height = displaySize;
      const displayCtx = displayCanvas.getContext('2d');
      displayCtx.imageSmoothingEnabled = false;
      displayCtx.drawImage(work, 0, 0, displaySize, displaySize);
      setProcessedImage(displayCanvas.toDataURL());
      // also restore input canvas base on finish
      const ctxInDone = canvasRef.current?.getContext('2d');
      if (ctxInDone && baseInImageRef.current) ctxInDone.putImageData(baseInImageRef.current, 0, 0);
      return;
    }

    const y = Math.floor(stepIndex / (size - 2*offset)) + offset;
    const x = (stepIndex % (size - 2*offset)) + offset;

    let acc=0;
    for(let ky=0;ky<kSize;ky++){
      for(let kx=0;kx<kSize;kx++){
        acc += grayData[y+ky-offset][x+kx-offset]*kernel[ky][kx];
      }
    }
    const val = Math.max(0, Math.min(255, Math.round(acc)));
    const idx = (y*size+x)*4;
    outImg.data[idx]=val;
    outImg.data[idx+1]=val;
    outImg.data[idx+2]=val;
    outImg.data[idx+3]=255;

    wctx.putImageData(outImg,0,0);
    
    // Create a scaled-up version for display during processing
    const stepDisplayCanvas = document.createElement('canvas');
    const stepDisplaySize = 384;
    stepDisplayCanvas.width = stepDisplaySize;
    stepDisplayCanvas.height = stepDisplaySize;
    const stepDisplayCtx = stepDisplayCanvas.getContext('2d');
    stepDisplayCtx.imageSmoothingEnabled = false;
    stepDisplayCtx.drawImage(work, 0, 0, stepDisplaySize, stepDisplaySize);
    setProcessedImage(stepDisplayCanvas.toDataURL());

    // ---- draw semi-transparent red fill with solid black border on the INPUT canvas ----
    const ctxIn = canvasRef.current.getContext('2d');
    // restore the base image so previous highlights don't accumulate/darken
    if (baseInImageRef.current) {
      ctxIn.putImageData(baseInImageRef.current, 0, 0);
    } else {
      ctxIn.clearRect(0,0,canvasRef.current.width, canvasRef.current.height);
    }

    // Scale the overlay to match the display size
    const canvasDisplaySize = canvasRef.current.width; // 384px
    const scale = canvasDisplaySize / size; // scale factor from grid to display
    
    ctxIn.save();
    ctxIn.fillStyle = 'rgba(255,0,0,0.05)'; // 5% red fill
    ctxIn.fillRect((x-offset) * scale, (y-offset) * scale, kSize * scale, kSize * scale);
    ctxIn.strokeStyle = '#000000';       // solid black border
    ctxIn.lineWidth = 2;
    ctxIn.strokeRect((x-offset) * scale, (y-offset) * scale, kSize * scale, kSize * scale);
    ctxIn.restore();

    addLog(`Processed pixel (${x},${y}) at step ${stepIndex}`);
  }

  useEffect(()=>{
    if(imageData) loadGrayscale();
  },[imageData,gridSize]);

  useEffect(()=>{
    if(grayData && stepIndex >= 0) stepConvolution();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[stepIndex, grayData]);

  useEffect(()=>{
    if(autoPlay){
      const id=setInterval(()=>setStepIndex(s=>s+1),200);
      return ()=>clearInterval(id);
    }
  },[autoPlay]);

  const DocumentationPanel = () => (
    <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center p-4 z-50">
      <div className="bg-gray-800 text-white rounded-lg max-w-4xl max-h-[90vh] overflow-y-auto p-6">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-2xl font-bold">🧠 Convolution Kernel Guide</h2>
          <button 
            onClick={() => setShowDocs(false)}
            className="text-gray-400 hover:text-white text-xl font-bold"
          >
            ✕
          </button>
        </div>
        
        <div className="space-y-8">
          {Object.entries(kernelDocs).map(([name, doc]) => (
            <div key={name} className="border border-gray-600 rounded-lg p-4">
              <h3 className="text-xl font-semibold mb-3 capitalize">{doc.analogy}</h3>
              
              <div className="grid md:grid-cols-2 gap-4 mb-4">
                <div>
                  <h4 className="font-medium mb-2">Original Kernel Matrix:</h4>
                  <div className="grid grid-cols-3 gap-1 w-fit">
                    {doc.matrix.map((row, i) => 
                      row.map((val, j) => (
                        <div key={`${i}-${j}`} className="w-8 h-8 bg-gray-700 text-center text-sm flex items-center justify-center border border-gray-500">
                          {val}
                        </div>
                      ))
                    )}
                  </div>
                </div>
                
                <div>
                  <h4 className="font-medium mb-2">Normalized (Used in App):</h4>
                  <div className="grid grid-cols-3 gap-1 w-fit">
                    {doc.normalized.map((row, i) => 
                      row.map((val, j) => (
                        <div key={`${i}-${j}`} className="w-12 h-8 bg-gray-700 text-center text-xs flex items-center justify-center border border-gray-500">
                          {val.toFixed(2)}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
              
              <div className="space-y-3">
                <div>
                  <h4 className="font-medium text-blue-300">What it does:</h4>
                  <p className="text-gray-300">{doc.explanation}</p>
                </div>
                
                <div>
                  <h4 className="font-medium text-green-300">How it works:</h4>
                  <p className="text-gray-300">{doc.howItWorks}</p>
                </div>
                
                <div>
                  <h4 className="font-medium text-yellow-300">Easy Analogy:</h4>
                  <p className="text-gray-300">{doc.visualAnalogy}</p>
                </div>
              </div>
              
              <button 
                onClick={() => {
                  selectPreset(name);
                  setShowDocs(false);
                }}
                className="mt-3 px-3 py-1 bg-blue-600 hover:bg-blue-700 rounded text-sm"
              >
                Try {name.charAt(0).toUpperCase() + name.slice(1)} Filter
              </button>
            </div>
          ))}
          
          <div className="border border-gray-600 rounded-lg p-4 bg-gray-750">
            <h3 className="text-xl font-semibold mb-3">🔢 Understanding Convolution Math</h3>
            <div className="space-y-2 text-gray-300">
              <p><strong>Convolution Formula:</strong> For each pixel, multiply kernel values by corresponding pixel values, then sum them up.</p>
              <p><strong>Normalization:</strong> Kernel values are divided by their sum to prevent images from becoming too bright or dark.</p>
              <p><strong>Edge Detection:</strong> Kernels with positive center and negative edges detect changes (edges).</p>
              <p><strong>Smoothing:</strong> Kernels with all positive values average neighboring pixels together.</p>
              <p><strong>Directional Effects:</strong> Asymmetric kernels create directional lighting or shadow effects.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 bg-gray-900 text-white min-h-screen">
      <h1 className="text-2xl font-bold text-center text-white">Interactive Convolution Teaching App</h1>

      <div className="flex justify-center gap-4 flex-wrap">
        <input type="file" accept="image/png, image/jpeg" onChange={handleImageUpload} className="text-white" />
        <button className="px-3 py-1 border border-gray-600 rounded bg-gray-700 hover:bg-gray-600 text-white" onClick={reset}>Reset</button>
        <button 
          className="px-3 py-1 border border-blue-600 rounded bg-blue-700 hover:bg-blue-600 text-white" 
          onClick={() => setShowDocs(true)}
        >
          📚 Learn About Kernels
        </button>
      </div>

      {imageData && <div className="flex justify-center"><img src={imageData} alt="Uploaded" className="max-h-96 border rounded" /></div>}

      <div className="text-center">
        <label className="block text-sm font-medium">Grid Size</label>
        <input type="range" min="4" max="32" step="2" value={gridSize} onChange={(e)=>setGridSize(Number(e.target.value))} />
        <p className="text-xs">{gridSize} x {gridSize}</p>
      </div>

      <div className="text-center">
        <label className="block text-sm font-medium">Kernel (3x3)</label>
        <div className="grid grid-cols-3 gap-1 mt-2 justify-center">
          {kernel.map((row,i)=>
            row.map((val,j)=>(
              <input key={`${i}-${j}`} type="number" value={val} onChange={(e)=>handleKernelChange(i,j,e.target.value)} className="w-12 border border-gray-600 text-center bg-gray-800 text-white" />
            ))
          )}
        </div>
        <div className="flex justify-center gap-2 mt-2">
          {Object.keys(presets).map(p=>(
            <button 
              key={p} 
              className={`px-2 py-1 border rounded ${mode===p?"bg-blue-600 text-white border-blue-600":"bg-gray-700 text-white hover:bg-gray-600 border-gray-600"}`} 
              onClick={()=>selectPreset(p)}>{p}</button>
          ))}
        </div>
      </div>

      <div className="text-center">
        <label className="block text-sm font-medium">Zoom Processed Image</label>
        <input type="range" min="1" max="20" step="1" value={zoom} onChange={(e)=>setZoom(Number(e.target.value))} />
        <p className="text-xs">Zoom: {zoom}x</p>
      </div>

      <div className="flex justify-center gap-4 items-center">
        <button className="px-3 py-1 border border-gray-600 rounded bg-gray-700 hover:bg-gray-600 text-white" onClick={()=>setStepIndex(stepIndex+1)}>Step</button>
        <button className="px-3 py-1 border border-gray-600 rounded bg-gray-700 hover:bg-gray-600 text-white" onClick={()=>setAutoPlay(!autoPlay)}>{autoPlay?"Pause":"Play"}</button>
        <span className="text-sm">Step: {stepIndex}</span>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="border w-full h-96 bg-white flex items-center justify-center">
          <canvas ref={canvasRef} className="max-w-full max-h-full bg-white" style={{ imageRendering: 'pixelated' }} />
        </div>
        <div className="border w-full h-96 bg-white flex items-center justify-center overflow-auto">
          {processedImage && (
            <img 
              src={processedImage} 
              alt="Processed result" 
              style={{ 
                transform: `scale(${zoom})`,
                transformOrigin: "center",
                imageRendering: 'pixelated' 
              }} 
              className="border rounded" 
            />
          )}
        </div>
      </div>

      <div className="border p-2 h-40 overflow-y-auto text-xs font-mono bg-gray-800 text-green-400">
        {logs.map((log, idx) => (
          <div key={idx}>{log}</div>
        ))}
      </div>

      {showDocs && <DocumentationPanel />}
    </div>
  );
}
