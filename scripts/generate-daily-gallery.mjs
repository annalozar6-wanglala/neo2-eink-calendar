#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { getDayLunarInfo } from '../web/src/core/lunar.js';
import { wmoCodeToInfo } from '../web/src/core/weather.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function lookupHolidayStatus(dateStr) {
  const year = String(dateStr || '').slice(0, 4);
  const filePath = path.join(repoRoot, 'web', 'src', 'data', 'holidays', `CN-${year}.json`);
  if (!fs.existsSync(filePath)) return { kind: 'normal', name: '' };
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const entry = data && data.days && data.days[dateStr];
    if (entry && (entry.type === 'holiday' || entry.type === 'workday')) {
      return { kind: entry.type, name: entry.name || '' };
    }
  } catch {
    // ignore
  }
  return { kind: 'normal', name: '' };
}

const WUHAN_COORDS = {
  name: process.env.CITY_NAME || '武汉',
  lat: Number(process.env.CITY_LAT || 30.5928),
  lon: Number(process.env.CITY_LON || 114.3055)
};

const STYLE_CATALOG = {
  oil_landscape: {
    id: 'oil_landscape',
    label: '油画',
    dither: 'grayscale16',
    artDirection:
      'Museum-grade monochrome chiaroscuro oil painting landscape on textured canvas (inspired by Camille Corot, Andrew Wyeth, and Wu Guanzhong tonal oil paintings). Expressive visible impasto oil brushstrokes, rich luminous silver-white sky and soft highlights, velvety 16-level grayscale midtones, balanced high-key lighting with zero crushed muddy dark blocks, poetic seasonal atmosphere.'
  },
  oil_still: {
    id: 'oil_still',
    label: '油画',
    dither: 'grayscale16',
    artDirection:
      'Intimate classic monochrome oil painting still life or quiet window vignette (inspired by Giorgio Morandi and Nordic chiaroscuro oil paintings). Tactile visible oil brush texture, luminous soft window daylight, rich bright whites and silky mid-grays tailored for 16-level E-Ink display, calm uncluttered composition, never murky or pitch-black.'
  },
  woodcut: {
    id: 'woodcut',
    label: '黑白木刻',
    dither: 'atkinson',
    artDirection:
      'Japanese & modern East-Asian monochrome woodcut / linocut block print on pure crisp white paper (#FFFFFF). Bold carved pure black (#000000) ink planes, crisp hand-carved white knife marks, zero muddy gray wash, 45% clean white breathing margin, museum-grade printmaking clarity.'
  },
  sumie: {
    id: 'sumie',
    label: '极简水墨',
    dither: 'grayscale16',
    artDirection:
      'Contemporary minimalist East-Asian sumi-e ink brush painting inspired by Feng Zikai and Qi Baishi on pure white xuan paper (#FFFFFF). Expressive dry black ink strokes paired with very restrained pale silver-gray ink accents, 55% generous spotless white negative space, tranquil poetic composition.'
  },
  pen_ink: {
    id: 'pen_ink',
    label: '钢笔线描',
    dither: 'grayscale16',
    artDirection:
      'Refined editorial black pen-and-ink line illustration (like The New Yorker spot art or classic botanical/architectural field sketches) on pure white paper (#FFFFFF). Razor-sharp fine black nib lines, crisp stippling or delicate cross-hatching, airy uncluttered composition with generous white space.'
  },
  swiss_poster: {
    id: 'swiss_poster',
    label: '瑞士海报',
    dither: 'atkinson',
    artDirection:
      'Minimalist Swiss International / Bauhaus monochrome graphic poster art on pure white background (#FFFFFF). Strong geometric abstraction of today\'s seasonal/weather motif using pure black shapes, crisp hairline rules, and subtle halftone dot geometry. Zero typography, zero letters.'
  }
};

const STYLE_ORDER = ['oil_landscape', 'oil_still', 'sumie', 'woodcut', 'pen_ink', 'swiss_poster'];

const DEFAULT_GEMINI_IMAGE_MODELS = [
  'gemini-3.1-flash-image',
  'gemini-2.5-flash-image',
  'gemini-3.1-flash-lite-image',
  'gemini-3-pro-image-preview'
];

function getShanghaiDateParts(overrideDate) {
  if (overrideDate && /^\d{4}-\d{2}-\d{2}$/.test(overrideDate.trim())) {
    const [y, m, d] = overrideDate.trim().split('-').map(Number);
    return { y, m, d, dateStr: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
  }
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const dateStr = fmt.format(new Date());
  const [y, m, d] = dateStr.split('-').map(Number);
  return { y, m, d, dateStr };
}

function getDayOfYear(y, m, d) {
  const start = Date.UTC(y, 0, 1);
  const cur = Date.UTC(y, m - 1, d);
  return Math.max(1, Math.floor((cur - start) / 86400000) + 1);
}

function getMoonPhaseName(lunarDay) {
  if (lunarDay === 1) return '朔月';
  if (lunarDay >= 2 && lunarDay <= 6) return '蛾眉月';
  if (lunarDay === 7 || lunarDay === 8) return '上弦月';
  if (lunarDay >= 9 && lunarDay <= 14) return '盈凸月';
  if (lunarDay === 15 || lunarDay === 16) return '望月';
  if (lunarDay >= 17 && lunarDay <= 21) return '亏凸月';
  if (lunarDay === 22 || lunarDay === 23) return '下弦月';
  return '残月';
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: ctrl.signal });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // keep raw text for error diagnosis
    }
    return { ok: res.ok, status: res.status, json, text };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWuhanWeather() {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${WUHAN_COORDS.lat}&longitude=${WUHAN_COORDS.lon}` +
    '&current=temperature_2m,weather_code,wind_speed_10m' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
    '&past_days=1&forecast_days=3&timezone=Asia%2FShanghai';
  try {
    const res = await fetchJsonWithTimeout(url, { headers: { 'User-Agent': 'Neo2DailyEdition/1.0' } }, 8000);
    if (!res.ok || !res.json || !res.json.daily) return null;
    const d = res.json.daily;
    const cur = res.json.current || {};
    // index 0 is yesterday (past_days=1), index 1 is today
    const idx = d.time && d.time.length >= 2 ? 1 : 0;
    const prevIdx = idx === 1 ? 0 : 0;
    const code = Number(cur.weather_code ?? d.weather_code?.[idx] ?? 0);
    const label = wmoCodeToInfo(code).label;
    const tMin = Math.round(Number(d.temperature_2m_min?.[idx] ?? 0));
    const tMax = Math.round(Number(d.temperature_2m_max?.[idx] ?? 0));
    const tNow = cur.temperature_2m !== undefined ? Math.round(Number(cur.temperature_2m)) : Math.round((tMin + tMax) / 2);
    const prevMax = Math.round(Number(d.temperature_2m_max?.[prevIdx] ?? tMax));
    const delta = tMax - prevMax;
    const precip = Math.round(Number(d.precipitation_probability_max?.[idx] ?? 0));
    return {
      code,
      label,
      tempNow: tNow,
      tempMin: tMin,
      tempMax: tMax,
      deltaVsYesterday: delta,
      precipProb: precip,
      summary: `${WUHAN_COORDS.name} ${tNow}° ${label}（${tMin}°/${tMax}°，降水${precip}%）`
    };
  } catch (err) {
    console.warn('[weather] fallback (non-fatal):', err.message);
    return null;
  }
}

async function fetchTopAiHeadlines() {
  const feeds = ['https://www.qbitai.com/feed', 'https://www.ithome.com/rss/'];
  const titles = [];
  for (const url of feeds) {
    try {
      const res = await fetchJsonWithTimeout(url, { headers: { 'User-Agent': 'Neo2DailyEdition/1.0' } }, 4500);
      if (!res.ok || !res.text) continue;
      const matches = [...res.text.matchAll(/<item\b[^>]*>[\s\S]*?<title[^>]*>([\s\S]*?)<\/title>/gi)];
      for (const m of matches.slice(0, 6)) {
        const clean = m[1]
          .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
          .replace(/<[^>]+>/g, '')
          .replace(/&amp;/g, '&')
          .replace(/\s+/g, ' ')
          .trim();
        if (clean && !titles.includes(clean)) {
          titles.push(clean);
          if (titles.length >= 3) return titles;
        }
      }
    } catch {
      // non-fatal
    }
  }
  return titles;
}

export function selectDailyStyles(ctx, count = 2, styleOverride = 'oil_painting') {
  const safeCount = Math.max(1, Math.min(3, Number(count) || 2));
  const mode = (styleOverride || 'oil_painting').trim();

  // Default: Oil painting gallery (Edition 1 = atmospheric oil landscape, Edition 2 = intimate oil still-life)
  if (mode === 'oil_painting') {
    const oilOrder = ctx.dayOfYear % 2 === 0
      ? ['oil_landscape', 'oil_still', 'sumie']
      : ['oil_still', 'oil_landscape', 'sumie'];
    return oilOrder.slice(0, safeCount);
  }

  if (mode !== 'auto' && STYLE_CATALOG[mode]) {
    const rest = STYLE_ORDER.filter((s) => s !== mode);
    return [mode, ...rest].slice(0, safeCount);
  }

  // Auto mix mode (starts with oil painting + contextual secondary style)
  const secondaryPool = ['sumie', 'woodcut', 'pen_ink', 'swiss_poster'];
  const weatherLabel = ctx.weather?.label || '';
  const isWet = /(雨|雪|雾|阴|霜)/.test(weatherLabel);
  const pickSecond = isWet ? 'sumie' : secondaryPool[ctx.dayOfYear % secondaryPool.length];
  return ['oil_landscape', pickSecond, 'oil_still'].slice(0, safeCount);
}

function buildEditorialMessages(ctx, selectedStyleIds) {
  const stylesBrief = selectedStyleIds
    .map((id, i) => {
      const s = STYLE_CATALOG[id];
      return `${i + 1}. styleId="${s.id}"（${s.label}）：${s.artDirection}`;
    })
    .join('\n');

  const systemPrompt = [
    '你是顶级纸本艺术台历《江城纸墨 · 每日画报》的艺术总监与文学策展人，专门为 6 英寸 300 PPI 黑白墨水屏（iReader Neo 2）策划每日图文。',
    '你必须严格输出纯 JSON（不要 Markdown 代码块、不要多余说明），格式为：',
    '{"editions":[{"styleId":"sumie","title":"4到8字中文画题","moodTag":"6到10字短标签","quote":{"text":"14到34字中文句子","author":"作者或今日短札","source":"出处或地点节令"},"imagePrompt":"English prompt for monochrome E-Ink illustration"}]}',
    '',
    '【文案铁律】',
    '1. 严禁 AI 鸡汤、严禁感叹号、严禁“加油/奔赴山海/砥砺前行/治愈系”等空洞热词。',
    '2. 第 1 篇优先从真实中外文学、古诗词或随笔名家（如丰子恺、汪曾祺、苏轼、张岱、沈从文、木心、周作人、博尔赫斯、里尔克、梭罗、松尾芭蕉等）中挑选一句与今日天气/节气/月相/心境高度贴合的真实名句，写准作者与出处；第 2 篇（若有）可写一句《单向历》风格的极简当代短札（author 填"今日短札"，source 填如"武汉 · 冬晴录"）。',
    '3. title 必须 4–8 个汉字，凝练如画册题签（例：《冬晴残荷》《雨窗温茶》《江风归鸟》）。',
    '4. moodTag 必须 6–10 个汉字，自然融入城市/天气/节令（例："武汉冬晴 · 望月"、"雨后微寒 · 周五"）。',
    '',
    '【墨水屏油画与画稿提示词铁律（imagePrompt 必须用英文）】',
    '1. 必须围绕今日真实上下文（武汉天气、季节/节气、月相、周末或工作日情绪）构思具体、有呼吸感的油画风景或案头静物意象，不要堆砌杂乱元素。',
    '2. 若为油画风格（oil_landscape / oil_still）：强调 luminous chiaroscuro monochrome oil painting, rich visible impasto canvas brushstrokes, bright sunlit/silver-gray highlights and airy atmospheric lighting tailored for 16-level E-Ink display, balanced tonal contrast without heavy pitch-black shadows；若为版画/水墨/线描风格：强调 pure white #FFFFFF background and crisp black ink.',
    '3. 画面严禁出现任何文字、汉字、英文字母、数字、签名、画框或水印：explicitly specify "no text, no calligraphy, no letters, no numbers, no signature, no border, no frame, no watermark".',
    '4. 如果有两篇，两篇的主题意象（如一幅江城远景油画 + 一幅室内窗边静物油画）必须明显区隔。'
  ].join('\n');

  const holidayDesc =
    ctx.holidayStatus.kind === 'holiday'
      ? `法定节假日（${ctx.holidayStatus.name || '假日'}）`
      : ctx.holidayStatus.kind === 'workday'
        ? `调休补班日（${ctx.holidayStatus.name || '补班'}）`
        : ctx.isWeekend
          ? '周末休息日'
          : `普通工作日（距周末 ${ctx.daysToWeekend} 天）`;

  const userPrompt = [
    `请为今天策划 ${selectedStyleIds.length} 组每日画报，严格按以下指定风格顺序生成：`,
    stylesBrief,
    '',
    '【今日真实上下文】',
    `- 公历：${ctx.dateStr}（${ctx.lunar.weekdayCn}），${holidayDesc}`,
    `- 农历：${ctx.lunar.gzYear}${ctx.lunar.zodiac}年 ${ctx.lunar.lunarFullCn}，月相：${ctx.moonPhase}`,
    `- 节气/节日：${ctx.lunar.jieQi || (ctx.lunar.festivals && ctx.lunar.festivals[0]) || (ctx.lunar.nextJieQi ? `距${ctx.lunar.nextJieQi.name}还有${ctx.lunar.nextJieQi.daysAway}天` : '寻常时日')}`,
    `- 城市与实时天气：${ctx.weather ? ctx.weather.summary : `${WUHAN_COORDS.name} · 寻常季节天气`}`,
    ctx.headlines.length > 0 ? `- 今日科技风向（仅作轻度灵感参考，不必生硬提及）：${ctx.headlines.join('；')}` : ''
  ]
    .filter(Boolean)
    .join('\n');

  return { systemPrompt, userPrompt };
}

function extractJsonObject(rawText) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error(`Invalid JSON from editorial model: ${cleaned.slice(0, 240)}`);
  }
}

async function callDeepSeekEditorial(systemPrompt, userPrompt) {
  const apiKey = (process.env.DEEPSEEK_API_KEY || '').trim();
  if (!apiKey) return null;
  const baseUrl = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '');
  const model = (process.env.DEEPSEEK_MODEL || 'deepseek-chat').trim();

  const res = await fetchJsonWithTimeout(
    `${baseUrl}/chat/completions`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.78,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ]
      })
    },
    35000
  );

  if (!res.ok) {
    throw new Error(`DeepSeek HTTP ${res.status}: ${(res.text || '').slice(0, 240)}`);
  }
  const content = res.json?.choices?.[0]?.message?.content;
  if (!content) throw new Error('DeepSeek returned empty message content');
  return { parsed: extractJsonObject(content), modelName: model };
}

async function callGeminiTextEditorial(systemPrompt, userPrompt) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) throw new Error('Neither DEEPSEEK_API_KEY nor GEMINI_API_KEY is configured');
  const model = (process.env.GEMINI_TEXT_MODEL || 'gemini-2.5-flash').trim();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const res = await fetchJsonWithTimeout(
    url,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.78,
          responseMimeType: 'application/json'
        }
      })
    },
    35000
  );

  if (!res.ok) {
    throw new Error(`Gemini Text HTTP ${res.status}: ${(res.text || '').slice(0, 240)}`);
  }
  const parts = res.json?.candidates?.[0]?.content?.parts || [];
  const text = parts.map((p) => p.text || '').join('\n').trim();
  if (!text) throw new Error('Gemini Text returned empty content');
  return { parsed: extractJsonObject(text), modelName: model };
}

function extractInlineImageFromGemini(json) {
  const candidates = json?.candidates || [];
  for (const cand of candidates) {
    const parts = cand?.content?.parts || [];
    for (const part of parts) {
      const inline = part.inlineData || part.inline_data;
      if (inline && inline.data) {
        return {
          mimeType: inline.mimeType || inline.mime_type || 'image/png',
          buffer: Buffer.from(inline.data, 'base64')
        };
      }
    }
  }
  return null;
}

async function downloadImageUrl(imageUrl, timeoutMs = 45000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(imageUrl, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Neo2DailyEdition/1.0' }
    });
    if (!res.ok) {
      throw new Error(`Image download HTTP ${res.status}`);
    }
    const mimeType = String(res.headers.get('content-type') || 'image/png').split(';')[0].trim();
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.byteLength <= 2048) {
      throw new Error('Downloaded image buffer too small');
    }
    return { mimeType, buffer };
  } finally {
    clearTimeout(timer);
  }
}

async function generateOpenAiCompatImage({ endpointUrl, apiKey, model, promptText, useImageSizeField = false }) {
  const body = useImageSizeField
    ? { model, prompt: promptText, image_size: '1024x1024' }
    : { model, prompt: promptText, size: '1024x1024' };

  const res = await fetchJsonWithTimeout(
    endpointUrl,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify(body)
    },
    60000
  );

  if (!res.ok) {
    throw new Error(`${model} HTTP ${res.status}: ${(res.text || '').slice(0, 200)}`);
  }

  const first =
    (Array.isArray(res.json?.images) && res.json.images[0]) ||
    (Array.isArray(res.json?.data) && res.json.data[0]) ||
    null;
  if (!first) {
    throw new Error(`${model}: empty image array in response`);
  }
  if (first.b64_json) {
    return { mimeType: 'image/png', buffer: Buffer.from(first.b64_json, 'base64'), modelName: model };
  }
  if (first.url) {
    const dl = await downloadImageUrl(first.url);
    return { ...dl, modelName: model };
  }
  throw new Error(`${model}: response had neither url nor b64_json`);
}

async function generateSiliconFlowImage(finalPrompt) {
  const apiKey = (process.env.SILICONFLOW_API_KEY || '').trim();
  if (!apiKey) return null;
  const customModel = (process.env.SILICONFLOW_IMAGE_MODEL || '').trim();
  const models = customModel
    ? [customModel, 'black-forest-labs/FLUX.1-schnell', 'Kwai-Kolors/Kolors'].filter((v, i, a) => a.indexOf(v) === i)
    : ['black-forest-labs/FLUX.1-schnell', 'Kwai-Kolors/Kolors'];
  const endpoints = [
    'https://api.siliconflow.cn/v1/images/generations',
    'https://api.siliconflow.com/v1/images/generations'
  ];
  const errors = [];
  for (const endpointUrl of endpoints) {
    for (const model of models) {
      try {
        return await generateOpenAiCompatImage({
          endpointUrl,
          apiKey,
          model,
          promptText: finalPrompt,
          useImageSizeField: true
        });
      } catch (err) {
        errors.push(`siliconflow(${model}): ${err.message}`);
      }
    }
  }
  throw new Error(errors.join(' | '));
}

async function generateZhipuImage(finalPrompt) {
  const apiKey = (process.env.ZHIPU_API_KEY || '').trim();
  if (!apiKey) return null;
  const model = (process.env.ZHIPU_IMAGE_MODEL || 'cogview-3-flash').trim();
  return generateOpenAiCompatImage({
    endpointUrl: 'https://open.bigmodel.cn/api/paas/v4/images/generations',
    apiKey,
    model,
    promptText: finalPrompt,
    useImageSizeField: false
  });
}

async function generateCustomImage(finalPrompt) {
  const endpointUrl = (process.env.IMAGE_API_URL || '').trim();
  const apiKey = (process.env.IMAGE_API_KEY || '').trim();
  if (!endpointUrl || !apiKey) return null;
  const model = (process.env.IMAGE_MODEL || 'gpt-image-1').trim();
  return generateOpenAiCompatImage({
    endpointUrl,
    apiKey,
    model,
    promptText: finalPrompt,
    useImageSizeField: false
  });
}

async function generateGeminiImage(finalPrompt) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;

  const customModel = (process.env.GEMINI_IMAGE_MODEL || '').trim();
  const candidates = customModel
    ? [customModel, ...DEFAULT_GEMINI_IMAGE_MODELS.filter((m) => m !== customModel)]
    : DEFAULT_GEMINI_IMAGE_MODELS;

  const errors = [];
  for (const model of candidates) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const payloads = [
      {
        contents: [{ role: 'user', parts: [{ text: finalPrompt }] }],
        generationConfig: {
          responseModalities: ['IMAGE'],
          imageConfig: { aspectRatio: '5:4' }
        }
      },
      {
        contents: [{ role: 'user', parts: [{ text: finalPrompt }] }],
        generationConfig: {
          responseModalities: ['TEXT', 'IMAGE']
        }
      }
    ];

    for (let attempt = 0; attempt < payloads.length; attempt += 1) {
      try {
        const res = await fetchJsonWithTimeout(
          url,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey
            },
            body: JSON.stringify(payloads[attempt])
          },
          60000
        );

        if (!res.ok) {
          const msg = `${model} (attempt ${attempt + 1}) HTTP ${res.status}: ${(res.text || '').slice(0, 180)}`;
          errors.push(msg);
          // Retry without imageConfig only on 400 Bad Request; otherwise move to next model
          if (res.status === 400 && attempt === 0) continue;
          break;
        }

        const img = extractInlineImageFromGemini(res.json);
        if (img && img.buffer.byteLength > 2048) {
          return { ...img, modelName: model };
        }
        errors.push(`${model} (attempt ${attempt + 1}): response contained no image bytes`);
      } catch (err) {
        errors.push(`${model} (attempt ${attempt + 1}): ${err.message}`);
      }
    }
  }

  throw new Error(`Gemini image models failed:\n- ${errors.join('\n- ')}`);
}

async function generateDailyArtwork(promptText, styleId = 'oil_landscape') {
  const isOil = styleId === 'oil_landscape' || styleId === 'oil_still';
  const suffix = isOil
    ? 'Strict technical constraints: luminous monochrome chiaroscuro oil painting with visible brushwork and rich bright highlights optimized for 16-level e-paper display, balanced bright tones (not pitch dark), absolutely no text, no letters, no characters, no numbers, no signature, no watermark, no frame, no border.'
    : 'Strict technical constraints: pure solid white #FFFFFF background, crisp monochrome black ink artwork for 300 PPI e-paper display, clean generous white margins, absolutely no text, no letters, no characters, no numbers, no watermark, no border, no frame.';
  const finalPrompt = `${promptText.trim()} ${suffix}`;

  const providers = [
    { name: 'SiliconFlow', fn: () => generateSiliconFlowImage(finalPrompt) },
    { name: 'Zhipu CogView', fn: () => generateZhipuImage(finalPrompt) },
    { name: 'Custom Image API', fn: () => generateCustomImage(finalPrompt) },
    { name: 'Gemini Image', fn: () => generateGeminiImage(finalPrompt) }
  ];

  const failures = [];
  let attempted = 0;
  for (const p of providers) {
    try {
      const result = await p.fn();
      if (result) return result;
    } catch (err) {
      attempted += 1;
      console.warn(`[image] ${p.name} failed:`, err.message);
      failures.push(`${p.name}: ${err.message}`);
    }
  }

  if (attempted === 0) {
    throw new Error('No image API key configured. Add SILICONFLOW_API_KEY, ZHIPU_API_KEY, or paid GEMINI_API_KEY to GitHub Secrets.');
  }
  throw new Error(`All configured image providers failed:\n- ${failures.join('\n- ')}`);
}

function optimizeImageForEink(inputPath, outputPngPath) {
  const pyScript = path.join(__dirname, 'optimize-eink-art.py');
  if (!fs.existsSync(pyScript)) return false;
  const pythonBins = process.platform === 'win32' ? ['python', 'python3'] : ['python3', 'python'];
  for (const bin of pythonBins) {
    try {
      execFileSync(bin, [pyScript, inputPath, outputPngPath], { stdio: 'inherit' });
      if (fs.existsSync(outputPngPath) && fs.statSync(outputPngPath).size > 1024) {
        return true;
      }
    } catch {
      // try next python binary
    }
  }
  return false;
}

function sanitizeEdition(raw, fallbackStyleId, idx, dateStr) {
  const styleId = STYLE_CATALOG[raw?.styleId] ? raw.styleId : fallbackStyleId;
  const styleSpec = STYLE_CATALOG[styleId] || STYLE_CATALOG.sumie;
  const title = String(raw?.title || '江城纸墨').trim().replace(/[《》「」]/g, '').slice(0, 12) || '江城纸墨';
  const moodTag = String(raw?.moodTag || `${WUHAN_COORDS.name} · 今日`).trim().slice(0, 16);
  const qText = String(raw?.quote?.text || '把今天这一页过好，明日自会展开。')
    .trim()
    .replace(/^[「“"]|[」”"]$/g, '')
    .slice(0, 48);
  const qAuthor = String(raw?.quote?.author || '今日短札').trim().slice(0, 16);
  const qSource = String(raw?.quote?.source || `${WUHAN_COORDS.name} · 纸本录`).trim().slice(0, 20);
  const imagePrompt = String(raw?.imagePrompt || `${styleSpec.artDirection} Minimalist seasonal quiet vignette.`).trim();

  return {
    id: `ai-${dateStr}-${idx + 1}`,
    date: dateStr,
    title,
    styleId: styleSpec.id,
    styleLabel: styleSpec.label,
    credit: `AI ${styleSpec.label}`,
    moodTag,
    recommendedDither: styleSpec.dither,
    fit: 'cover',
    imagePrompt,
    quote: {
      text: qText,
      author: qAuthor,
      source: qSource
    }
  };
}

function pruneOldEditions(outputDir, keepDays = 30) {
  const editionsDir = path.join(outputDir, 'editions');
  if (!fs.existsSync(editionsDir)) return;
  const entries = fs
    .readdirSync(editionsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(d.name))
    .map((d) => d.name)
    .sort();
  if (entries.length <= keepDays) return;
  const toRemove = entries.slice(0, entries.length - keepDays);
  for (const name of toRemove) {
    fs.rmSync(path.join(editionsDir, name), { recursive: true, force: true });
    console.log(`[prune] removed old edition: ${name}`);
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has('--dry-run');

  const { y, m, d, dateStr } = getShanghaiDateParts(process.env.TARGET_DATE);
  const lunar = getDayLunarInfo(y, m, d);
  const holidayStatus = lookupHolidayStatus(dateStr);
  const weekdayIndex = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const isWeekend = weekdayIndex === 0 || weekdayIndex === 6;
  const daysToWeekend = isWeekend ? 0 : 6 - weekdayIndex;
  const dayOfYear = getDayOfYear(y, m, d);
  const moonPhase = getMoonPhaseName(lunar.lunarDay);

  const [weather, headlines] = await Promise.all([fetchWuhanWeather(), fetchTopAiHeadlines()]);

  const ctx = {
    y,
    m,
    d,
    dateStr,
    dayOfYear,
    weekdayIndex,
    isWeekend,
    daysToWeekend,
    lunar,
    moonPhase,
    holidayStatus,
    weather,
    headlines
  };

  const artCount = Math.max(1, Math.min(3, Number(process.env.ART_COUNT || 2)));
  const styleOverride = (process.env.STYLE_OVERRIDE || 'oil_painting').trim();
  const selectedStyles = selectDailyStyles(ctx, artCount, styleOverride);
  const { systemPrompt, userPrompt } = buildEditorialMessages(ctx, selectedStyles);

  console.log(`[daily-gallery] Date=${dateStr} Styles=${selectedStyles.join(', ')} Weather=${weather ? weather.summary : 'unavailable'}`);

  if (dryRun) {
    console.log('\n--- SYSTEM PROMPT ---\n' + systemPrompt);
    console.log('\n--- USER PROMPT ---\n' + userPrompt);
    console.log('\n[dry-run] Context and prompt pipeline verified cleanly.');
    return;
  }

  let editorialResult = null;
  try {
    editorialResult = await callDeepSeekEditorial(systemPrompt, userPrompt);
  } catch (err) {
    console.warn('[editorial] DeepSeek failed, falling back to Gemini text:', err.message);
  }
  if (!editorialResult) {
    editorialResult = await callGeminiTextEditorial(systemPrompt, userPrompt);
  }

  const rawEditions = Array.isArray(editorialResult.parsed?.editions) ? editorialResult.parsed.editions : [];
  if (rawEditions.length === 0) {
    throw new Error('Editorial model returned empty editions array');
  }

  const outputDir = path.resolve(repoRoot, process.env.OUTPUT_DIR || '.daily-edition-out');
  const dayDir = path.join(outputDir, 'editions', dateStr);
  fs.mkdirSync(dayDir, { recursive: true });

  const finalItems = [];
  let imageModelUsed = '';

  for (let i = 0; i < selectedStyles.length; i += 1) {
    const raw = rawEditions[i] || rawEditions[0];
    const edition = sanitizeEdition(raw, selectedStyles[i], i, dateStr);
    console.log(`[image ${i + 1}/${selectedStyles.length}] Generating "${edition.title}" (${edition.styleLabel})...`);

    const generated = await generateDailyArtwork(edition.imagePrompt, edition.styleId);
    imageModelUsed = generated.modelName;

    const ext = generated.mimeType.includes('jpeg') ? '.jpg' : generated.mimeType.includes('webp') ? '.webp' : '.png';
    const rawTmpPath = path.join(dayDir, `art-${i + 1}-raw${ext}`);
    const finalJpgPath = path.join(dayDir, `art-${i + 1}.jpg`);
    fs.writeFileSync(rawTmpPath, generated.buffer);

    const optimized = optimizeImageForEink(rawTmpPath, finalJpgPath);
    let imageFileName = `art-${i + 1}.jpg`;
    if (optimized) {
      fs.rmSync(rawTmpPath, { force: true });
    } else {
      imageFileName = `art-${i + 1}${ext}`;
      fs.renameSync(rawTmpPath, path.join(dayDir, imageFileName));
    }

    const sizeKb = (fs.statSync(path.join(dayDir, imageFileName)).size / 1024).toFixed(1);
    console.log(`[image ${i + 1}] Saved ${imageFileName} (${sizeKb} KB, model=${generated.modelName})`);

    finalItems.push({
      id: edition.id,
      date: edition.date,
      title: edition.title,
      styleId: edition.styleId,
      styleLabel: edition.styleLabel,
      credit: `${edition.credit} · ${edition.moodTag}`,
      moodTag: edition.moodTag,
      recommendedDither: edition.recommendedDither,
      fit: edition.fit,
      imagePath: `editions/${dateStr}/${imageFileName}`,
      quote: edition.quote
    });
  }

  const manifest = {
    schemaVersion: 1,
    date: dateStr,
    generatedAt: new Date().toISOString(),
    city: WUHAN_COORDS.name,
    weatherSummary: weather ? weather.summary : '',
    generator: {
      textModel: editorialResult.modelName,
      imageModel: imageModelUsed
    },
    items: finalItems
  };

  const manifestJson = `${JSON.stringify(manifest, null, 2)}\n`;
  fs.writeFileSync(path.join(dayDir, 'manifest.json'), manifestJson, 'utf8');
  fs.writeFileSync(path.join(outputDir, 'daily.json'), manifestJson, 'utf8');
  pruneOldEditions(outputDir, 30);

  console.log(`[daily-gallery] Published ${finalItems.length} edition(s) to ${dayDir}`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error('[daily-gallery] FATAL:', err);
    process.exit(1);
  });
}
