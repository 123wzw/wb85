import JsonParserModule from './json_parser.js';
import SimdJsonModule from './simdjson_parser.js';

let wasmModule = null;
let simdJsonInstance = null;

function generateSampleJSON(sizeKB) {
  const obj = {
    metadata: {
      generatedAt: new Date().toISOString(),
      sizeKB: sizeKB,
      description: 'Benchmark test data'
    },
    users: [],
    products: [],
    orders: [],
    analytics: {
      timestamps: [],
      metrics: {}
    }
  };

  const firstNames = ['张', '李', '王', '刘', '陈', '杨', '赵', '黄', '周', '吴'];
  const lastNames = ['伟', '芳', '娜', '敏', '静', '强', '磊', '军', '洋', '勇'];
  const cities = ['北京', '上海', '广州', '深圳', '杭州', '成都', '武汉', '西安', '南京', '重庆'];
  const productNames = ['智能手机', '笔记本电脑', '无线耳机', '智能手表', '平板电脑', '相机', '音箱', '路由器', '键盘', '显示器'];

  let targetSize = sizeKB * 1024;
  let userId = 1;
  let productId = 1;
  let orderId = 1;

  while (JSON.stringify(obj).length < targetSize) {
    for (let i = 0; i < 10 && JSON.stringify(obj).length < targetSize; i++) {
      const firstName = firstNames[Math.floor(Math.random() * firstNames.length)];
      const lastName = lastNames[Math.floor(Math.random() * lastNames.length)];
      obj.users.push({
        id: userId++,
        name: firstName + lastName,
        age: 18 + Math.floor(Math.random() * 50),
        email: `user${userId}@example.com`,
        city: cities[Math.floor(Math.random() * cities.length)],
        isActive: Math.random() > 0.3,
        scores: [
          Math.floor(Math.random() * 100),
          Math.floor(Math.random() * 100),
          Math.floor(Math.random() * 100)
        ]
      });
    }

    for (let i = 0; i < 5 && JSON.stringify(obj).length < targetSize; i++) {
      obj.products.push({
        id: productId++,
        name: productNames[Math.floor(Math.random() * productNames.length)],
        price: Math.round((100 + Math.random() * 9900) * 100) / 100,
        stock: Math.floor(Math.random() * 1000),
        category: ['电子产品', '家居', '服装', '食品', '图书'][Math.floor(Math.random() * 5)],
        ratings: {
          average: Math.round((3 + Math.random() * 2) * 10) / 10,
          count: Math.floor(Math.random() * 10000)
        },
        tags: Array.from({ length: 3 + Math.floor(Math.random() * 3) }, () => 
          ['热销', '新品', '限时折扣', '会员专享', '包邮'][Math.floor(Math.random() * 5)]
        )
      });
    }

    for (let i = 0; i < 8 && JSON.stringify(obj).length < targetSize; i++) {
      obj.orders.push({
        id: orderId++,
        userId: Math.floor(Math.random() * userId) + 1,
        productId: Math.floor(Math.random() * productId) + 1,
        quantity: 1 + Math.floor(Math.random() * 10),
        totalPrice: Math.round((100 + Math.random() * 5000) * 100) / 100,
        status: ['pending', 'paid', 'shipped', 'delivered', 'cancelled'][Math.floor(Math.random() * 5)],
        orderDate: new Date(Date.now() - Math.random() * 365 * 24 * 60 * 60 * 1000).toISOString(),
        shippingAddress: {
          street: `街道${Math.floor(Math.random() * 1000)}号`,
          city: cities[Math.floor(Math.random() * cities.length)],
          zipCode: `${10000 + Math.floor(Math.random() * 90000)}`
        }
      });
    }

    for (let i = 0; i < 20 && JSON.stringify(obj).length < targetSize; i++) {
      obj.analytics.timestamps.push(Date.now() - Math.random() * 86400000);
    }

    if (JSON.stringify(obj).length < targetSize) {
      obj.analytics.metrics[`metric_${Object.keys(obj.analytics.metrics).length}`] = {
        value: Math.random() * 1000,
        unit: ['count', 'percentage', 'ms', 'bytes'][Math.floor(Math.random() * 4)],
        trend: Math.random() > 0.5 ? 'up' : 'down'
      };
    }
  }

  return JSON.stringify(obj, null, 2);
}

function formatTime(ms) {
  if (ms < 1) return (ms * 1000).toFixed(2) + ' μs';
  if (ms < 1000) return ms.toFixed(2) + ' ms';
  return (ms / 1000).toFixed(2) + ' s';
}

function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

function calculateStats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mean = sorted.reduce((a, b) => a + b, 0) / sorted.length;
  const variance = sorted.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / sorted.length;
  const stdDev = Math.sqrt(variance);
  return {
    mean,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    stdDev,
    median: sorted.length % 2 === 0 
      ? (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
      : sorted[Math.floor(sorted.length / 2)]
  };
}

function estimateObjectMemory(obj) {
  if (obj === null || obj === undefined) return 8;
  
  switch (typeof obj) {
    case 'boolean':
      return 4;
    case 'number':
      return 8;
    case 'string':
      let strBytes = 0;
      for (let i = 0; i < obj.length; i++) {
        const code = obj.charCodeAt(i);
        if (code < 0x80) strBytes += 1;
        else if (code < 0x800) strBytes += 2;
        else if (code >= 0xD800 && code <= 0xDBFF) { strBytes += 4; i++; }
        else strBytes += 3;
      }
      return 40 + strBytes;
    case 'object':
      if (Array.isArray(obj)) {
        let arrBytes = 32 + obj.length * 8;
        for (const elem of obj) {
          arrBytes += estimateObjectMemory(elem);
        }
        return arrBytes;
      } else {
        let objBytes = 72;
        const keys = Object.keys(obj);
        for (const key of keys) {
          objBytes += 40 + key.length * 2;
          objBytes += estimateObjectMemory(obj[key]);
        }
        return objBytes;
      }
    default:
      return 8;
  }
}

function estimateSimdJsonMemory(jsonSize, parseResult) {
  const baseOverhead = 64 * 1024;
  const paddedSize = jsonSize + 32;
  const domOverhead = Math.floor(jsonSize * 1.5);
  return baseOverhead + paddedSize + domOverhead;
}

async function benchmarkNative(jsonStr, iterations) {
  const times = [];
  const memories = [];
  let result = null;
  
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    result = JSON.parse(jsonStr);
    const end = performance.now();
    times.push(end - start);
    memories.push(estimateObjectMemory(result));
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  
  return {
    stats: calculateStats(times),
    memoryStats: calculateStats(memories),
    times,
    memories,
    result,
    success: true
  };
}

async function benchmarkWasm(jsonStr, iterations) {
  if (!wasmModule) {
    throw new Error('WASM module not loaded');
  }
  
  const times = [];
  const memories = [];
  const breakdowns = [];
  let result = null;
  
  for (let i = 0; i < iterations; i++) {
    const timing = wasmModule.parseJson(jsonStr);
    times.push(timing.total_time * 1000);
    memories.push(timing.total_memory_bytes);
    breakdowns.push({
      tokenize: timing.tokenize_time * 1000,
      parse: timing.parse_time * 1000,
      build: timing.build_time * 1000,
      tokensMemory: timing.tokens_memory_bytes,
      astMemory: timing.ast_memory_bytes
    });
    result = timing.success;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  
  const avgBreakdown = {
    tokenize: breakdowns.reduce((a, b) => a + b.tokenize, 0) / breakdowns.length,
    parse: breakdowns.reduce((a, b) => a + b.parse, 0) / breakdowns.length,
    build: breakdowns.reduce((a, b) => a + b.build, 0) / breakdowns.length,
    tokensMemory: breakdowns.reduce((a, b) => a + b.tokensMemory, 0) / breakdowns.length,
    astMemory: breakdowns.reduce((a, b) => a + b.astMemory, 0) / breakdowns.length
  };
  
  return {
    stats: calculateStats(times),
    memoryStats: calculateStats(memories),
    times,
    memories,
    breakdown: avgBreakdown,
    result,
    success: true
  };
}

async function benchmarkSimdJson(jsonStr, iterations) {
  if (!simdJsonInstance) {
    throw new Error('simdjson not loaded');
  }
  
  const times = [];
  const memories = [];
  let result = null;
  const jsonSize = new Blob([jsonStr]).size;
  
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    const padded = simdJsonInstance.allocatePaddedString(jsonStr);
    const parseResult = simdJsonInstance.parse(padded);
    simdJsonInstance.deallocatePaddedString(padded);
    const end = performance.now();
    times.push(end - start);
    memories.push(estimateSimdJsonMemory(jsonSize, parseResult));
    result = parseResult.success;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  
  return {
    stats: calculateStats(times),
    memoryStats: calculateStats(memories),
    times,
    memories,
    result,
    success: true
  };
}

function updateResults(nativeResult, wasmResult, simdResult, jsonSize) {
  const nativeMean = nativeResult.stats.mean;
  const wasmMean = wasmResult.stats.mean;
  const simdMean = simdResult.stats.mean;
  
  const nativeMem = nativeResult.memoryStats.mean;
  const wasmMem = wasmResult.memoryStats.mean;
  const simdMem = simdResult.memoryStats.mean;
  
  document.getElementById('nativeTime').textContent = nativeMean.toFixed(2);
  document.getElementById('wasmTime').textContent = wasmMean.toFixed(2);
  document.getElementById('simdTime').textContent = simdMean.toFixed(2);
  
  document.getElementById('nativeMemory').textContent = formatSize(nativeMem);
  document.getElementById('wasmMemory').textContent = formatSize(wasmMem);
  document.getElementById('simdMemory').textContent = formatSize(simdMem);
  
  const maxTime = Math.max(nativeMean, wasmMean, simdMean);
  
  document.getElementById('nativeBar').style.width = (nativeMean / maxTime * 100) + '%';
  document.getElementById('wasmBar').style.width = (wasmMean / maxTime * 100) + '%';
  document.getElementById('simdBar').style.width = (simdMean / maxTime * 100) + '%';
  
  document.getElementById('nativeBarValue').textContent = nativeMean.toFixed(2) + 'ms';
  document.getElementById('wasmBarValue').textContent = wasmMean.toFixed(2) + 'ms';
  document.getElementById('simdBarValue').textContent = simdMean.toFixed(2) + 'ms';
  
  const maxMem = Math.max(nativeMem, wasmMem, simdMem);
  
  document.getElementById('nativeMemBar').style.width = (nativeMem / maxMem * 100) + '%';
  document.getElementById('wasmMemBar').style.width = (wasmMem / maxMem * 100) + '%';
  document.getElementById('simdMemBar').style.width = (simdMem / maxMem * 100) + '%';
  
  document.getElementById('nativeMemBarValue').textContent = formatSize(nativeMem);
  document.getElementById('wasmMemBarValue').textContent = formatSize(wasmMem);
  document.getElementById('simdMemBarValue').textContent = formatSize(simdMem);
  
  const totalWasmTime = wasmMean;
  document.getElementById('flameTotalTime').textContent = totalWasmTime.toFixed(2) + ' ms';
  
  const tokenizePct = (wasmResult.breakdown.tokenize / totalWasmTime * 100);
  const parsePct = (wasmResult.breakdown.parse / totalWasmTime * 100);
  const buildPct = (wasmResult.breakdown.build / totalWasmTime * 100);
  
  document.getElementById('tokenizeBar').style.width = tokenizePct + '%';
  document.getElementById('parseBar').style.width = parsePct + '%';
  document.getElementById('buildBar').style.width = buildPct + '%';
  
  document.getElementById('tokenizeTime').textContent = wasmResult.breakdown.tokenize.toFixed(2) + ' ms';
  document.getElementById('parseTime').textContent = wasmResult.breakdown.parse.toFixed(2) + ' ms';
  document.getElementById('buildTime').textContent = wasmResult.breakdown.build.toFixed(2) + ' ms';
  
  const fastest = Math.min(nativeMean, wasmMean, simdMean);
  const leastMem = Math.min(nativeMem, wasmMem, simdMem);
  
  const detailsBody = document.getElementById('detailsBody');
  detailsBody.innerHTML = '';
  
  const parsers = [
    { name: '原生 JSON.parse', result: nativeResult, color: '#10b981', id: 'native' },
    { name: 'C++ WASM 手写', result: wasmResult, color: '#3b82f6', id: 'wasm' },
    { name: 'simdjson WASM', result: simdResult, color: '#8b5cf6', id: 'simd' }
  ];
  
  parsers.forEach(parser => {
    const stats = parser.result.stats;
    const memStats = parser.result.memoryStats;
    const throughput = (jsonSize / 1024 / 1024) / (stats.mean / 1000);
    const relativeSpeed = fastest / stats.mean;
    const relativeMemory = leastMem / memStats.mean;
    
    const isSlowest = stats.mean === Math.max(nativeMean, wasmMean, simdMean);
    const isLargestMem = memStats.mean === Math.max(nativeMem, wasmMem, simdMem);
    
    const row = document.createElement('tr');
    row.className = `interactive-row ${isSlowest ? 'anomaly-slow' : ''} ${isLargestMem ? 'anomaly-mem' : ''}`;
    row.dataset.parserId = parser.id;
    
    row.innerHTML = `
      <td class="parser-name"><span style="color: ${parser.color}; font-weight: 600;">${parser.name}</span></td>
      <td class="metric-time ${isSlowest ? 'anomaly' : ''}" data-metric="time">${stats.mean.toFixed(4)}</td>
      <td class="metric-time">${stats.min.toFixed(4)}</td>
      <td class="metric-time">${stats.max.toFixed(4)}</td>
      <td class="metric-time">${stats.stdDev.toFixed(4)}</td>
      <td class="metric-throughput">${throughput.toFixed(2)}</td>
      <td class="metric-speed">${relativeSpeed.toFixed(2)}x</td>
      <td class="metric-memory ${isLargestMem ? 'anomaly' : ''}" data-metric="memory">${formatSize(memStats.mean)}</td>
      <td class="metric-memory-efficiency">${relativeMemory.toFixed(2)}x</td>
    `;
    
    row.addEventListener('mouseenter', (e) => highlightAnomaly(e, parser.id));
    row.addEventListener('mouseleave', clearHighlight);
    
    detailsBody.appendChild(row);
  });
  
  const headerCells = document.querySelectorAll('.details-table th');
  headerCells.forEach(cell => {
    cell.addEventListener('mouseenter', (e) => highlightColumn(e));
    cell.addEventListener('mouseleave', clearColumnHighlight);
  });
  
  document.getElementById('resultsSection').classList.remove('hidden');
  
  let winner = parsers.reduce((a, b) => a.result.stats.mean < b.result.stats.mean ? a : b);
  let memWinner = parsers.reduce((a, b) => a.result.memoryStats.mean < b.result.memoryStats.mean ? a : b);
  let message = `测试完成！最快: ${winner.name} (${winner.result.stats.mean.toFixed(2)} ms) | 最省内存: ${memWinner.name} (${formatSize(memWinner.result.memoryStats.mean)})`;
  showStatus(message, 'success');
}

function highlightAnomaly(e, parserId) {
  const row = e.currentTarget;
  const timeCell = row.querySelector('.metric-time[data-metric="time"]');
  const memCell = row.querySelector('.metric-memory[data-metric="memory"]');
  
  document.querySelectorAll('.details-table tr').forEach(r => r.classList.remove('highlight-row'));
  row.classList.add('highlight-row');
  
  if (timeCell && timeCell.classList.contains('anomaly')) {
    document.querySelectorAll('.details-table .metric-time').forEach(c => c.classList.remove('highlight-anomaly'));
    document.querySelectorAll(`.details-table tr[data-parser-id="${parserId}"] .metric-time`).forEach(c => c.classList.add('highlight-anomaly'));
    document.querySelectorAll('.bar-chart .bar-row').forEach(r => r.classList.remove('highlight-anomaly-bar'));
    document.getElementById(parserId + 'Bar')?.parentElement?.parentElement?.classList.add('highlight-anomaly-bar');
  }
  
  if (memCell && memCell.classList.contains('anomaly')) {
    document.querySelectorAll('.details-table .metric-memory').forEach(c => c.classList.remove('highlight-anomaly'));
    document.querySelectorAll(`.details-table tr[data-parser-id="${parserId}"] .metric-memory`).forEach(c => c.classList.add('highlight-anomaly'));
    document.querySelectorAll('.memory-chart .bar-row').forEach(r => r.classList.remove('highlight-anomaly-bar'));
    document.getElementById(parserId + 'MemBar')?.parentElement?.parentElement?.classList.add('highlight-anomaly-bar');
  }
}

function clearHighlight() {
  document.querySelectorAll('.details-table tr').forEach(r => r.classList.remove('highlight-row'));
  document.querySelectorAll('.details-table .metric-time, .details-table .metric-memory').forEach(c => c.classList.remove('highlight-anomaly'));
  document.querySelectorAll('.bar-chart .bar-row, .memory-chart .bar-row').forEach(r => r.classList.remove('highlight-anomaly-bar'));
}

function highlightColumn(e) {
  const cell = e.currentTarget;
  const colIndex = Array.from(cell.parentElement.children).indexOf(cell);
  
  document.querySelectorAll('.details-table th, .details-table td').forEach(c => c.classList.remove('highlight-col'));
  document.querySelectorAll('.details-table th').forEach(c => {
    if (Array.from(c.parentElement.children).indexOf(c) === colIndex) {
      c.classList.add('highlight-col');
    }
  });
  document.querySelectorAll('.details-table tr').forEach(row => {
    const cell = row.children[colIndex];
    if (cell) cell.classList.add('highlight-col');
  });
}

function clearColumnHighlight() {
  document.querySelectorAll('.details-table th, .details-table td').forEach(c => c.classList.remove('highlight-col'));
}

function showStatus(message, type = 'info') {
  const statusEl = document.getElementById('statusMessage');
  statusEl.className = `status-message ${type}`;
  statusEl.textContent = message;
}

function updateInputStats() {
  const input = document.getElementById('jsonInput').value;
  document.getElementById('charCount').textContent = `字符数: ${input.length.toLocaleString()}`;
  document.getElementById('sizeInfo').textContent = `大小: ${formatSize(new Blob([input]).size)}`;
}

async function init() {
  showStatus('正在加载 WASM 模块...', 'info');
  
  try {
    wasmModule = await JsonParserModule();
    console.log('C++ WASM parser loaded');
  } catch (e) {
    console.error('Failed to load C++ WASM parser:', e);
    showStatus('C++ WASM 解析器加载失败，请确保已编译 (运行 npm run build:wasm)', 'error');
  }
  
  try {
    const simdModule = await SimdJsonModule();
    simdJsonInstance = simdModule.createSimdJson();
    console.log('simdjson WASM loaded');
  } catch (e) {
    console.error('Failed to load simdjson:', e);
    showStatus('simdjson WASM 加载失败，请确保已编译 (运行 npm run build:wasm)', 'error');
  }
  
  if (wasmModule && simdJsonInstance) {
    showStatus('所有模块加载完成，可以开始测试', 'success');
  }
  
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      const tabId = btn.dataset.tab;
      document.getElementById('tab-' + tabId).classList.add('active');
    });
  });
  
  document.getElementById('jsonInput').addEventListener('input', updateInputStats);
  
  document.getElementById('loadSmall').addEventListener('click', () => {
    document.getElementById('jsonInput').value = generateSampleJSON(1);
    updateInputStats();
  });
  
  document.getElementById('loadMedium').addEventListener('click', () => {
    document.getElementById('jsonInput').value = generateSampleJSON(100);
    updateInputStats();
  });
  
  document.getElementById('loadLarge').addEventListener('click', () => {
    document.getElementById('jsonInput').value = generateSampleJSON(1024);
    updateInputStats();
  });
  
  document.getElementById('runBenchmark').addEventListener('click', async () => {
    const jsonStr = document.getElementById('jsonInput').value.trim();
    const iterations = parseInt(document.getElementById('iterations').value);
    
    if (!jsonStr) {
      showStatus('请输入 JSON 字符串', 'error');
      return;
    }
    
    try {
      JSON.parse(jsonStr);
    } catch (e) {
      showStatus(`JSON 格式错误: ${e.message}`, 'error');
      return;
    }
    
    const jsonSize = new Blob([jsonStr]).size;
    
    const btn = document.getElementById('runBenchmark');
    btn.disabled = true;
    btn.textContent = '测试中...';
    
    showStatus(`正在运行 ${iterations} 次测试...`, 'info');
    
    try {
      const [nativeResult, wasmResult, simdResult] = await Promise.all([
        benchmarkNative(jsonStr, iterations),
        benchmarkWasm(jsonStr, iterations),
        benchmarkSimdJson(jsonStr, iterations)
      ]);
      
      updateResults(nativeResult, wasmResult, simdResult, jsonSize);
    } catch (e) {
      showStatus(`测试失败: ${e.message}`, 'error');
      console.error(e);
    } finally {
      btn.disabled = false;
      btn.textContent = '🚀 开始性能测试';
    }
  });
  
  const sampleJson = generateSampleJSON(10);
  document.getElementById('jsonInput').value = sampleJson;
  updateInputStats();
}

init();
