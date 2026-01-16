const STORAGE_KEY = "trendsbar:data:v1";
const SETTINGS_KEY = "trendsbar:settings:v1";

const state = {
  tab: "batch",
  data: {
    roots: [],
    keywords: [],
    records: [],
    batchKeywords: [],
    keywordHistory: {}
  },
  settings: {
    useCompare: true,
    compareWord: "GPTs",
    timeRange: "now 7-d",
    geoRange: ""
  },
  dragState: null,
  currentAnalysis: {
    keyword: "",
    source: "google"
  },
  currentHistoryKeyword: ""
};

function uid() {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function formatDate(date) {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}/${month}/${day}`;
}

async function load() {
  try {
    const res = await chrome.storage.local.get([STORAGE_KEY, SETTINGS_KEY]);
    if (res[STORAGE_KEY]) {
      state.data = { ...state.data, ...res[STORAGE_KEY] };
      // 确保数组字段存在
      if (!state.data.batchKeywords) {
        state.data.batchKeywords = [];
      }
      if (!state.data.keywordHistory) {
        state.data.keywordHistory = {};
      }
    }
    if (res[SETTINGS_KEY]) {
      state.settings = { ...state.settings, ...res[SETTINGS_KEY] };
    }
  } catch (e) {
    console.error("加载失败:", e);
  }
}

async function save() {
  await chrome.storage.local.set({ [STORAGE_KEY]: state.data });
}

async function saveSettings() {
  await chrome.storage.local.set({ [SETTINGS_KEY]: state.settings });
}

function setTab(tab) {
  state.tab = tab;
  document.querySelectorAll(".tab").forEach((btn) => {
    const isActive = btn.dataset.tab === tab;
    btn.classList.toggle("is-active", isActive);
    btn.setAttribute("aria-selected", isActive ? "true" : "false");
  });
  
  document.getElementById("batchView").hidden = tab !== "batch";
  document.getElementById("analysisView").hidden = tab !== "analysis";
  document.getElementById("recordsView").hidden = tab !== "records";
  
  if (tab === "batch") {
    renderRoots();
    renderKeywords();
  } else if (tab === "records") {
    renderRootsRecord();
    renderKeywordsRecord();
    renderRecords();
  }
}

function analyzeKeyword(keyword) {
  if (!keyword) return;
  
  state.currentAnalysis.keyword = keyword;
  state.currentAnalysis.source = "google";
  
  document.getElementById("analysisResults").hidden = false;
  updateAnalysisFrame();
  
  // 添加到分析记录
  const existing = state.data.records.find(r => r.keyword === keyword);
  if (existing) {
    existing.time = Date.now();
  } else {
    state.data.records.unshift({
      id: uid(),
      keyword,
      time: Date.now(),
      starred: false
    });
  }
  save();
}

function updateAnalysisFrame() {
  const keyword = state.currentAnalysis.keyword;
  const source = state.currentAnalysis.source;
  const frame = document.getElementById("analysisFrame");
  
  let url = "";
  
  switch (source) {
    case "google":
      url = `https://www.google.com/search?q=${encodeURIComponent(keyword)}&igu=1`;
      break;
    case "time":
      const timeRange = encodeURIComponent(state.settings.timeRange);
      const geo = state.settings.geoRange;
      url = `https://trends.google.com/trends/explore?date=${timeRange}`;
      if (geo) url += `&geo=${geo}`;
      url += `&q=${encodeURIComponent(keyword)}`;
      break;
    case "geo":
      url = `https://trends.google.com/trends/explore?date=now%207-d&q=${encodeURIComponent(keyword)}`;
      break;
    case "bing":
      url = `https://www.bing.com/search?q=${encodeURIComponent(keyword)}`;
      break;
    case "domains":
      url = `https://query.domains/zh-hans`;
      break;
    case "ahrefs":
      // Ahrefs 在新标签页打开
      window.open(`https://ahrefs.com/keyword-difficulty?input=${encodeURIComponent(keyword)}`, "_blank");
      return;
  }
  
  frame.src = url;
}

function openGoogleTrends(keyword) {
  const encodedKeyword = encodeURIComponent(keyword);
  const timeRange = encodeURIComponent(state.settings.timeRange);
  const geo = state.settings.geoRange;
  
  let url = `https://trends.google.com/trends/explore?date=${timeRange}`;
  if (geo) {
    url += `&geo=${geo}`;
  }
  
  if (state.settings.useCompare && state.settings.compareWord) {
    const encodedCompare = encodeURIComponent(state.settings.compareWord);
    url += `&q=${encodedCompare},${encodedKeyword}`;
  } else {
    url += `&q=${encodedKeyword}`;
  }
  
  chrome.tabs.create({ url });
  
  // 添加到记�?  addRecord(keyword);
}

function addRecord(keyword) {
  const existing = state.data.records.find(r => r.keyword === keyword);
  if (existing) {
    existing.time = Date.now();
  } else {
    state.data.records.unshift({
      id: uid(),
      keyword,
      time: Date.now(),
      starred: false
    });
  }
  save();
  if (state.tab === "records") render();
}

function toggleStar(id, type) {
  const item = state.data[type].find(k => k.id === id);
  if (item) item.starred = !item.starred;
  save();
  render();
}

function deleteItem(id, type) {
  state.data[type] = state.data[type].filter(k => k.id !== id);
  save();
  render();
}

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (e) {
    console.error("复制失败:", e);
  }
}

function render() {
  if (state.tab === "batch") {
    renderBatchKeywords();
    updateBatchCount();
  } else if (state.tab === "records") {
    renderRootsRecord();
    renderKeywordsRecord();
    renderRecords();
  }
}

function renderBatchKeywords() {
  const list = document.getElementById("batchKeywordList");
  const emptyState = document.getElementById("batchKeywordEmpty");
  const table = document.querySelector("#batchView .batch-table");
  list.innerHTML = "";
  
  if (state.data.batchKeywords.length === 0) {
    if (table) table.hidden = true;
    emptyState.hidden = false;
    return;
  }
  
  if (table) table.hidden = false;
  emptyState.hidden = true;
  const tpl = document.getElementById("batchItemTpl");
  
  state.data.batchKeywords.forEach((item, index) => {
    const node = tpl.content.firstElementChild.cloneNode(true);
    node.querySelector(".batch-index").textContent = `${index + 1}`;
    
    const keywordEl = node.querySelector(".batch-keyword");
    keywordEl.textContent = item.keyword;
    // 点击词汇查看 Google Trends
    keywordEl.addEventListener("click", () => {
      openGoogleTrends(item.keyword);
    });
    
    // 词汇历史按钮 - 打开历史记录弹窗
    node.querySelector(".history").addEventListener("click", () => {
      openHistoryModal(item.keyword);
    });
    
    // 检查是否已经是收藏关键词
    const starBtn = node.querySelector(".star");
    const isKeyword = state.data.keywords.find(k => k.keyword === item.keyword);
    if (isKeyword) {
      starBtn.classList.add("active");
    }
    starBtn.addEventListener("click", () => {
      const existingKeyword = state.data.keywords.find(k => k.keyword === item.keyword);
      if (existingKeyword) {
        state.data.keywords = state.data.keywords.filter(k => k.keyword !== item.keyword);
        starBtn.classList.remove("active");
      } else {
        state.data.keywords.push({ id: uid(), keyword: item.keyword, starred: false });
        starBtn.classList.add("active");
      }
      save();
      render();
    });
    
    // 检查是否已经是词根
    const cloverBtn = node.querySelector(".clover");
    const isRoot = state.data.roots.find(r => r.keyword === item.keyword);
    if (isRoot) {
      cloverBtn.classList.add("active");
    }
    cloverBtn.addEventListener("click", () => {
      const existingRoot = state.data.roots.find(r => r.keyword === item.keyword);
      if (existingRoot) {
        state.data.roots = state.data.roots.filter(r => r.keyword !== item.keyword);
        cloverBtn.classList.remove("active");
      } else {
        state.data.roots.push({ id: uid(), keyword: item.keyword, starred: false });
        cloverBtn.classList.add("active");
      }
      save();
      render();
    });
    
    node.querySelector(".del").addEventListener("click", () => {
      state.data.batchKeywords = state.data.batchKeywords.filter(k => k.id !== item.id);
      save();
      render();
    });
    
    list.appendChild(node);
  });
}

function renderRootsRecord() {
  const list = document.getElementById("rootListRecord");
  const emptyState = document.getElementById("rootEmptyRecord");
  list.innerHTML = "";
  
  if (state.data.roots.length === 0) {
    emptyState.hidden = false;
    return;
  }
  
  emptyState.hidden = true;
  const tpl = document.getElementById("keywordItemTpl");
  for (const item of state.data.roots) {
    const node = tpl.content.firstElementChild.cloneNode(true);
    node.querySelector(".keyword-text").textContent = item.keyword;
    
    // 检查是否已经是收藏关键词
    const starBtn = node.querySelector(".star");
    const isKeyword = state.data.keywords.find(k => k.keyword === item.keyword);
    if (isKeyword) {
      starBtn.classList.add("active");
    }
    starBtn.addEventListener("click", () => {
      const existingKeyword = state.data.keywords.find(k => k.keyword === item.keyword);
      if (existingKeyword) {
        state.data.keywords = state.data.keywords.filter(k => k.keyword !== item.keyword);
        starBtn.classList.remove("active");
      } else {
        state.data.keywords.push({ id: uid(), keyword: item.keyword, starred: false });
        starBtn.classList.add("active");
      }
      save();
      render();
    });
    
    node.querySelector(".search").addEventListener("click", () => {
      openGoogleTrends(item.keyword);
    });
    
    // 词根栏里的条目，词根按钮始终为绿色
    const cloverBtn = node.querySelector(".clover");
    cloverBtn.classList.add("active");
    cloverBtn.addEventListener("click", () => {
      // 点击取消词根状态，从词根列表移除
      state.data.roots = state.data.roots.filter(r => r.id !== item.id);
      save();
      render();
    });
    
    node.querySelector(".del").addEventListener("click", () => {
      deleteItem(item.id, "roots");
    });
    
    setupDragAndDrop(node, "roots", item.id);
    list.appendChild(node);
  }
}

function updateBatchCount() {
  // 按钮文字固定为"打开链接"
}

function openBatchLinks() {
  const timeRange = document.getElementById("batchTimeRange").value;
  const geo = document.getElementById("batchGeoRange").value;
  const startIndex = parseInt(document.getElementById("batchStartIndex").value) || 0;
  const linkCount = parseInt(document.getElementById("batchLinkCount").value) || 5;
  
  const allKeywords = state.data.batchKeywords.map(k => k.keyword);
  
  if (allKeywords.length === 0) {
    alert("请先添加分析词汇");
    return;
  }
  
  // 根据起始索引和数量截取关键词
  const selectedKeywords = allKeywords.slice(startIndex, startIndex + linkCount);
  
  if (selectedKeywords.length === 0) {
    alert("没有可打开的链接");
    return;
  }
  
  selectedKeywords.forEach(keyword => {
    const encodedKeyword = encodeURIComponent(keyword);
    const encodedTime = encodeURIComponent(timeRange);
    
    let url = `https://trends.google.com/trends/explore?date=${encodedTime}`;
    if (geo) {
      url += `&geo=${geo}`;
    }
    
    // 根据设置决定是否与 GPTs 对比
    if (state.settings.useCompare) {
      url += `&q=GPTs,${encodedKeyword}`;
    } else {
      url += `&q=${encodedKeyword}`;
    }
    
    chrome.tabs.create({ url });
  });
}

function renderKeywordsRecord() {
  const list = document.getElementById("keywordListRecord");
  const emptyState = document.getElementById("keywordEmptyRecord");
  list.innerHTML = "";
  
  if (state.data.keywords.length === 0) {
    emptyState.hidden = false;
    return;
  }
  
  emptyState.hidden = true;
  const tpl = document.getElementById("keywordItemTpl");
  for (const item of state.data.keywords) {
    const node = tpl.content.firstElementChild.cloneNode(true);
    node.querySelector(".keyword-text").textContent = item.keyword;
    
    // 收藏关键词栏里的条目，收藏按钮始终为黄色
    const starBtn = node.querySelector(".star");
    starBtn.classList.add("active");
    starBtn.addEventListener("click", () => {
      // 点击取消收藏状态，从收藏关键词列表移除
      state.data.keywords = state.data.keywords.filter(k => k.id !== item.id);
      save();
      render();
    });
    
    node.querySelector(".search").addEventListener("click", () => {
      openGoogleTrends(item.keyword);
    });
    
    // 检查是否已经是词根
    const cloverBtn = node.querySelector(".clover");
    const isRoot = state.data.roots.find(r => r.keyword === item.keyword);
    if (isRoot) {
      cloverBtn.classList.add("active");
    }
    cloverBtn.addEventListener("click", () => {
      const existingRoot = state.data.roots.find(r => r.keyword === item.keyword);
      if (existingRoot) {
        state.data.roots = state.data.roots.filter(r => r.keyword !== item.keyword);
        cloverBtn.classList.remove("active");
      } else {
        state.data.roots.push({ id: uid(), keyword: item.keyword, starred: false });
        cloverBtn.classList.add("active");
      }
      save();
      render();
    });
    
    node.querySelector(".del").addEventListener("click", () => {
      deleteItem(item.id, "keywords");
    });
    
    setupDragAndDrop(node, "keywords", item.id);
    list.appendChild(node);
  }
}

function setupDragAndDrop(node, listType, id) {
  node.addEventListener("dragstart", (e) => {
    state.dragState = { listType, id, fromIndex: getItemIndex(listType, id) };
    node.classList.add("dragging");
  });

  node.addEventListener("dragend", () => {
    node.classList.remove("dragging");
    state.dragState = null;
  });

  node.addEventListener("dragover", (e) => {
    e.preventDefault();
    if (!state.dragState || state.dragState.listType !== listType) return;
    
    const afterElement = getDragAfterElement(node.parentElement, e.clientY);
    const dragging = document.querySelector(".dragging");
    if (afterElement == null) {
      node.parentElement.appendChild(dragging);
    } else {
      node.parentElement.insertBefore(dragging, afterElement);
    }
  });

  node.addEventListener("drop", async (e) => {
    e.preventDefault();
    if (!state.dragState || state.dragState.listType !== listType) return;
    
    const toIndex = getItemIndex(listType, id);
    const fromIndex = state.dragState.fromIndex;
    
    if (fromIndex !== toIndex) {
      moveItem(listType, fromIndex, toIndex);
      await save();
      render();
    }
  });
}

function getItemIndex(listType, id) {
  const list = state.data[listType];
  return list.findIndex(item => item.id === id);
}

function moveItem(listType, fromIndex, toIndex) {
  const list = state.data[listType];
  const [item] = list.splice(fromIndex, 1);
  list.splice(toIndex, 0, item);
}

function getDragAfterElement(container, y) {
  const draggableElements = [...container.querySelectorAll(".keyword-item:not(.dragging)")];
  
  return draggableElements.reduce((closest, child) => {
    const box = child.getBoundingClientRect();
    const offset = y - box.top - box.height / 2;
    
    if (offset < 0 && offset > closest.offset) {
      return { offset: offset, element: child };
    } else {
      return closest;
    }
  }, { offset: Number.NEGATIVE_INFINITY }).element;
}

function renderRoots() {
  const list = document.getElementById("rootList");
  list.innerHTML = "";
  
  const tpl = document.getElementById("keywordItemTpl");
  for (const item of state.data.roots) {
    const node = tpl.content.firstElementChild.cloneNode(true);
    node.querySelector(".keyword-text").textContent = item.keyword;
    
    // 检查是否已经是收藏关键词
    const starBtn = node.querySelector(".star");
    const isKeyword = state.data.keywords.find(k => k.keyword === item.keyword);
    if (isKeyword) {
      starBtn.classList.add("active");
    }
    starBtn.addEventListener("click", () => {
      const existingKeyword = state.data.keywords.find(k => k.keyword === item.keyword);
      if (existingKeyword) {
        state.data.keywords = state.data.keywords.filter(k => k.keyword !== item.keyword);
        starBtn.classList.remove("active");
      } else {
        state.data.keywords.push({ id: uid(), keyword: item.keyword, starred: false });
        starBtn.classList.add("active");
      }
      save();
      render();
    });
    
    node.querySelector(".search").addEventListener("click", () => {
      openGoogleTrends(item.keyword);
    });
    
    // 词根栏里的条目，词根按钮始终为绿色
    const cloverBtn = node.querySelector(".clover");
    cloverBtn.classList.add("active");
    cloverBtn.addEventListener("click", () => {
      // 点击取消词根状态，从词根列表移除
      state.data.roots = state.data.roots.filter(r => r.id !== item.id);
      save();
      render();
    });
    
    node.querySelector(".del").addEventListener("click", () => {
      deleteItem(item.id, "roots");
    });
    
    setupDragAndDrop(node, "roots", item.id);
    list.appendChild(node);
  }
}

function renderKeywords() {
  const list = document.getElementById("keywordList");
  list.innerHTML = "";
  
  const tpl = document.getElementById("keywordItemTpl");
  for (const item of state.data.keywords) {
    const node = tpl.content.firstElementChild.cloneNode(true);
    node.querySelector(".keyword-text").textContent = item.keyword;
    
    // 收藏关键词栏里的条目，收藏按钮始终为黄色
    const starBtn = node.querySelector(".star");
    starBtn.classList.add("active");
    starBtn.addEventListener("click", () => {
      // 点击取消收藏状态，从收藏关键词列表移除
      state.data.keywords = state.data.keywords.filter(k => k.id !== item.id);
      save();
      render();
    });
    
    node.querySelector(".search").addEventListener("click", () => {
      openGoogleTrends(item.keyword);
    });
    
    const cloverBtn = node.querySelector(".clover");
    // 检查是否已经是词根
    const isRoot = state.data.roots.find(r => r.keyword === item.keyword);
    if (isRoot) {
      cloverBtn.classList.add("active");
    }
    cloverBtn.addEventListener("click", () => {
      const existingRoot = state.data.roots.find(r => r.keyword === item.keyword);
      if (existingRoot) {
        // 已是词根，移除
        state.data.roots = state.data.roots.filter(r => r.keyword !== item.keyword);
        cloverBtn.classList.remove("active");
      } else {
        // 不是词根，添加
        state.data.roots.push({ id: uid(), keyword: item.keyword, starred: false });
        cloverBtn.classList.add("active");
      }
      save();
      render();
    });
    
    node.querySelector(".del").addEventListener("click", () => {
      deleteItem(item.id, "keywords");
    });
    
    setupDragAndDrop(node, "keywords", item.id);
    list.appendChild(node);
  }
}

function renderRecords() {
  const list = document.getElementById("recordsList");
  const emptyState = document.getElementById("recordsEmpty");
  const table = document.querySelector("#recordsView .records-table");
  list.innerHTML = "";
  
  if (state.data.records.length === 0) {
    table.hidden = true;
    emptyState.hidden = false;
    return;
  }
  
  table.hidden = false;
  emptyState.hidden = true;
  
  const tpl = document.getElementById("recordItemTpl");
  for (const item of state.data.records) {
    const node = tpl.content.firstElementChild.cloneNode(true);
    node.querySelector(".record-keyword").textContent = item.keyword;
    node.querySelector(".record-time").textContent = formatDate(item.time);
    
    const starBtn = node.querySelector(".star");
    // 检查是否已经是收藏关键词
    const isKeyword = state.data.keywords.find(k => k.keyword === item.keyword);
    if (isKeyword) {
      starBtn.classList.add("active");
    }
    starBtn.addEventListener("click", () => {
      const existingKeyword = state.data.keywords.find(k => k.keyword === item.keyword);
      if (existingKeyword) {
        // 已是收藏，移除
        state.data.keywords = state.data.keywords.filter(k => k.keyword !== item.keyword);
        starBtn.classList.remove("active");
      } else {
        // 不是收藏，添加
        state.data.keywords.push({ id: uid(), keyword: item.keyword, starred: false });
        starBtn.classList.add("active");
      }
      save();
      render();
    });
    
    node.querySelector(".open").addEventListener("click", () => {
      openGoogleTrends(item.keyword);
    });
    
    const cloverBtn = node.querySelector(".clover");
    // 检查是否已经是词根
    const isRoot = state.data.roots.find(r => r.keyword === item.keyword);
    if (isRoot) {
      cloverBtn.classList.add("active");
    }
    cloverBtn.addEventListener("click", () => {
      const existingRoot = state.data.roots.find(r => r.keyword === item.keyword);
      if (existingRoot) {
        // 已是词根，移除
        state.data.roots = state.data.roots.filter(r => r.keyword !== item.keyword);
        cloverBtn.classList.remove("active");
      } else {
        // 不是词根，添加
        state.data.roots.push({ id: uid(), keyword: item.keyword, starred: false });
        cloverBtn.classList.add("active");
      }
      save();
      render();
    });
    
    node.querySelector(".del").addEventListener("click", () => {
      deleteItem(item.id, "records");
    });
    
    list.appendChild(node);
  }
}

function deleteRenderRecordsAlt() {
  // 移除这个函数，不再需要
}

// 历史记录相关函数
function openHistoryModal(keyword) {
  state.currentHistoryKeyword = keyword;
  document.getElementById("historyModalTitle").textContent = `"${keyword}" 的历史记录`;
  document.getElementById("historyImageInput").value = "";
  renderHistoryList();
  document.getElementById("historyModal").hidden = false;
}

function renderHistoryList() {
  const keyword = state.currentHistoryKeyword;
  const list = document.getElementById("historyList");
  const emptyState = document.getElementById("historyEmpty");
  list.innerHTML = "";
  
  const history = state.data.keywordHistory[keyword] || [];
  
  if (history.length === 0) {
    emptyState.hidden = false;
    list.hidden = true;
    return;
  }
  
  emptyState.hidden = true;
  list.hidden = false;
  
  // 按日期倒序排列
  const sortedHistory = [...history].sort((a, b) => new Date(b.date) - new Date(a.date));
  
  sortedHistory.forEach((record) => {
    const recordEl = document.createElement("div");
    recordEl.className = "history-record";
    
    const headerEl = document.createElement("div");
    headerEl.className = "history-record-header";
    
    const dateEl = document.createElement("span");
    dateEl.className = "history-record-date";
    dateEl.textContent = record.date;
    
    const deleteBtn = document.createElement("button");
    deleteBtn.className = "history-record-delete";
    deleteBtn.textContent = "删除";
    deleteBtn.addEventListener("click", () => {
      deleteHistoryRecord(keyword, record.date);
    });
    
    headerEl.appendChild(dateEl);
    headerEl.appendChild(deleteBtn);
    recordEl.appendChild(headerEl);
    
    // 显示截图
    if (record.image) {
      const imgEl = document.createElement("img");
      imgEl.className = "history-record-image";
      imgEl.src = record.image;
      imgEl.alt = `${keyword} - ${record.date}`;
      imgEl.addEventListener("click", () => {
        showImagePreview(record.image);
      });
      recordEl.appendChild(imgEl);
    }
    
    list.appendChild(recordEl);
  });
}

function showImagePreview(imageSrc) {
  document.getElementById("previewImage").src = imageSrc;
  document.getElementById("imagePreviewModal").hidden = false;
}

function addHistoryRecord(keyword, imageData) {
  if (!state.data.keywordHistory[keyword]) {
    state.data.keywordHistory[keyword] = [];
  }
  
  const today = new Date().toISOString().split("T")[0];
  
  // 检查今天是否已有记录
  const existingIndex = state.data.keywordHistory[keyword].findIndex(r => r.date === today);
  
  if (existingIndex >= 0) {
    // 更新今天的记录
    state.data.keywordHistory[keyword][existingIndex].image = imageData;
  } else {
    // 添加新记录
    state.data.keywordHistory[keyword].push({
      date: today,
      image: imageData
    });
  }
  
  save();
  renderHistoryList();
}

function deleteHistoryRecord(keyword, date) {
  if (state.data.keywordHistory[keyword]) {
    state.data.keywordHistory[keyword] = state.data.keywordHistory[keyword].filter(r => r.date !== date);
    if (state.data.keywordHistory[keyword].length === 0) {
      delete state.data.keywordHistory[keyword];
    }
    save();
    renderHistoryList();
  }
}

async function main() {
  await load();
  
  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => setTab(btn.dataset.tab));
  });
  
  // 批量打开链接
  document.getElementById("openBatchLinks").addEventListener("click", openBatchLinks);
  
  // 刷新按钮 - 重置为默认值
  document.getElementById("refreshBatchCount").addEventListener("click", () => {
    document.getElementById("batchStartIndex").value = "0";
    document.getElementById("batchLinkCount").value = "5";
  });
  
  // 添加分析词汇
  const batchKeywordInput = document.getElementById("batchKeywordInput");
  const batchKeywordInputField = batchKeywordInput.querySelector(".inline-input");
  
  document.getElementById("addBatchKeyword").addEventListener("click", () => {
    batchKeywordInput.hidden = false;
    batchKeywordInputField.focus();
  });
  
  batchKeywordInput.querySelector(".save-inline").addEventListener("click", async () => {
    const keyword = batchKeywordInputField.value.trim();
    if (keyword) {
      state.data.batchKeywords.push({ id: uid(), keyword });
      await save();
      batchKeywordInputField.value = "";
      batchKeywordInput.hidden = true;
      render();
    }
  });
  
  batchKeywordInput.querySelector(".cancel-inline").addEventListener("click", () => {
    batchKeywordInputField.value = "";
    batchKeywordInput.hidden = true;
  });
  
  // 添加词根
  const rootInput = document.getElementById("rootInput");
  const rootInputField = rootInput.querySelector(".inline-input");
  
  document.getElementById("addRoot").addEventListener("click", () => {
    rootInput.hidden = false;
    rootInputField.focus();
  });
  
  rootInput.querySelector(".save-inline").addEventListener("click", async () => {
    const keyword = rootInputField.value.trim();
    if (keyword) {
      state.data.roots.push({ id: uid(), keyword, starred: false });
      await save();
      rootInputField.value = "";
      rootInput.hidden = true;
      render();
    }
  });
  
  rootInput.querySelector(".cancel-inline").addEventListener("click", () => {
    rootInputField.value = "";
    rootInput.hidden = true;
  });
  
  rootInputField.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      rootInput.querySelector(".save-inline").click();
    } else if (e.key === "Escape") {
      rootInput.querySelector(".cancel-inline").click();
    }
  });
  
  // 添加关键�?  const keywordInput = document.getElementById("keywordInput");
  const keywordInputField = keywordInput.querySelector(".inline-input");
  
  document.getElementById("addKeyword").addEventListener("click", () => {
    keywordInput.hidden = false;
    keywordInputField.focus();
  });
  
  keywordInput.querySelector(".save-inline").addEventListener("click", async () => {
    const keyword = keywordInputField.value.trim();
    if (keyword) {
      state.data.keywords.push({ id: uid(), keyword, starred: false });
      await save();
      keywordInputField.value = "";
      keywordInput.hidden = true;
      render();
    }
  });
  
  keywordInput.querySelector(".cancel-inline").addEventListener("click", () => {
    keywordInputField.value = "";
    keywordInput.hidden = true;
  });
  
  keywordInputField.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      keywordInput.querySelector(".save-inline").click();
    } else if (e.key === "Escape") {
      keywordInput.querySelector(".cancel-inline").click();
    }
  });
  
  document.getElementById("clearRecords").addEventListener("click", () => {
    if (confirm("确定清空所有记录？")) {
      state.data.records = [];
      save();
      render();
    }
  });
  
  // 词根记录页面的添加功�?  const rootInputRecord = document.getElementById("rootInputRecord");
  const rootInputFieldRecord = rootInputRecord.querySelector(".inline-input");
  
  document.getElementById("addRootRecord").addEventListener("click", () => {
    rootInputRecord.hidden = false;
    rootInputFieldRecord.focus();
  });
  
  rootInputRecord.querySelector(".save-inline").addEventListener("click", async () => {
    const keyword = rootInputFieldRecord.value.trim();
    if (keyword) {
      state.data.roots.push({ id: uid(), keyword, starred: false });
      await save();
      rootInputFieldRecord.value = "";
      rootInputRecord.hidden = true;
      render();
    }
  });
  
  rootInputRecord.querySelector(".cancel-inline").addEventListener("click", () => {
    rootInputFieldRecord.value = "";
    rootInputRecord.hidden = true;
  });
  
  rootInputFieldRecord.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      rootInputRecord.querySelector(".save-inline").click();
    } else if (e.key === "Escape") {
      rootInputRecord.querySelector(".cancel-inline").click();
    }
  });
  
  const keywordInputRecord = document.getElementById("keywordInputRecord");
  const keywordInputFieldRecord = keywordInputRecord.querySelector(".inline-input");
  
  document.getElementById("addKeywordRecord").addEventListener("click", () => {
    keywordInputRecord.hidden = false;
    keywordInputFieldRecord.focus();
  });
  
  keywordInputRecord.querySelector(".save-inline").addEventListener("click", async () => {
    const keyword = keywordInputFieldRecord.value.trim();
    if (keyword) {
      state.data.keywords.push({ id: uid(), keyword, starred: false });
      await save();
      keywordInputFieldRecord.value = "";
      keywordInputRecord.hidden = true;
      render();
    }
  });
  
  keywordInputRecord.querySelector(".cancel-inline").addEventListener("click", () => {
    keywordInputFieldRecord.value = "";
    keywordInputRecord.hidden = true;
  });
  
  keywordInputFieldRecord.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      keywordInputRecord.querySelector(".save-inline").click();
    } else if (e.key === "Escape") {
      keywordInputRecord.querySelector(".cancel-inline").click();
    }
  });
  
  // 设置弹窗
  const modal = document.getElementById("settingsModal");
  const useCompareEl = document.getElementById("useCompare");
  
  document.getElementById("settingsBtn").addEventListener("click", () => {
    useCompareEl.checked = state.settings.useCompare;
    modal.hidden = false;
  });
  
  document.getElementById("closeSettings").addEventListener("click", () => {
    modal.hidden = true;
  });
  
  document.getElementById("saveSettings").addEventListener("click", async () => {
    state.settings.useCompare = useCompareEl.checked;
    await saveSettings();
    modal.hidden = true;
  });
  
  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.hidden = true;
  });
  
  // 历史记录弹窗
  const historyModal = document.getElementById("historyModal");
  
  document.getElementById("closeHistory").addEventListener("click", () => {
    document.getElementById("historyModal").hidden = true;
  });
  
  historyModal.addEventListener("click", (e) => {
    if (e.target === historyModal) {
      document.getElementById("historyModal").hidden = true;
    }
  });
  
  // 上传截图
  document.getElementById("historyImageInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        addHistoryRecord(state.currentHistoryKeyword, event.target.result);
      };
      reader.readAsDataURL(file);
    }
  });
  
  // 粘贴截图
  document.addEventListener("paste", (e) => {
    const historyModal = document.getElementById("historyModal");
    if (historyModal.hidden) return;
    
    const items = e.clipboardData?.items;
    if (!items) return;
    
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          const reader = new FileReader();
          reader.onload = (event) => {
            addHistoryRecord(state.currentHistoryKeyword, event.target.result);
          };
          reader.readAsDataURL(file);
        }
        break;
      }
    }
  });
  
  // 图片预览弹窗
  const imagePreviewModal = document.getElementById("imagePreviewModal");
  
  document.getElementById("closeImagePreview").addEventListener("click", () => {
    imagePreviewModal.hidden = true;
  });
  
  imagePreviewModal.addEventListener("click", (e) => {
    if (e.target === imagePreviewModal) {
      imagePreviewModal.hidden = true;
    }
  });
  
  document.getElementById("historyToStar").addEventListener("click", async () => {
    const keyword = state.currentHistoryKeyword;
    const exists = state.data.keywords.find(k => k.keyword === keyword);
    if (!exists) {
      state.data.keywords.push({ id: uid(), keyword, starred: false });
      await save();
      render();
    }
    document.getElementById("historyModal").hidden = true;
  });
  
  document.getElementById("historyToRoot").addEventListener("click", async () => {
    const keyword = state.currentHistoryKeyword;
    const exists = state.data.roots.find(r => r.keyword === keyword);
    if (!exists) {
      state.data.roots.push({ id: uid(), keyword, starred: false });
      await save();
      render();
    }
    document.getElementById("historyModal").hidden = true;
  });
  
  // 词义分析
  document.getElementById("analyzeBtn").addEventListener("click", () => {
    const keyword = document.getElementById("analysisInput").value.trim();
    if (keyword) {
      analyzeKeyword(keyword);
    }
  });
  
  document.getElementById("analysisInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      document.getElementById("analyzeBtn").click();
    }
  });
  
  document.querySelectorAll(".analysis-tab-simple").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".analysis-tab-simple").forEach(t => t.classList.remove("active"));
      tab.classList.add("active");
      state.currentAnalysis.source = tab.dataset.source;
      updateAnalysisFrame();
    });
  });
  
  // 跳转按钮
  document.getElementById("jumpBtn").addEventListener("click", () => {
    const frame = document.getElementById("analysisFrame");
    if (frame.src) {
      window.open(frame.src, "_blank");
    }
  });
  
  render();
}

main();
