const STORAGE_KEY = "alt-group-income-expense";
const THEME_STORAGE_KEY = "alt-group-income-expense-theme";
const ACCOUNT_STORAGE_KEY = "alt-group-income-expense-account";
const SESSION_STORAGE_KEY = "alt-group-income-expense-session";
const CLOUD_SESSION_KEY = "alt-group-income-expense-cloud-session";
const CLOUD_REFRESH_TOKEN_KEY = "alt-group-income-expense-cloud-refresh-token";
const CLOUD_PROFILE_KEY = "alt-group-income-expense-cloud-profile";
const SHAREHOLDERS_STORAGE_KEY = "alt-group-income-expense-shareholders";
const ASSETS_STORAGE_KEY = "alt-group-income-expense-assets";
const USER_PHOTOS_STORAGE_KEY = "alt-group-income-expense-user-photos";
const SHARE_UNIT_PRICE = 10000000;
const isOnlineApp = Boolean(window.SUPABASE_CONFIG?.url && window.SUPABASE_CONFIG?.publishableKey);

const seedTransactions = [
  { id: "1", type: "income", date: "2026-12-24", category: "လစာ", amount: 850000, description: "ဒီဇင်ဘာလ လစာ" },
  { id: "2", type: "expense", date: "2026-12-22", category: "အိမ်ခန်း", amount: 180000, description: "အိမ်ခန်းခ" },
  { id: "3", type: "expense", date: "2026-12-20", category: "အစားအသောက်", amount: 45000, description: "ဈေးဝယ်" },
  { id: "4", type: "income", date: "2026-12-18", category: "လုပ်ငန်းဝင်ငွေ", amount: 320000, description: "မိတ်ဖက်စာရင်း" },
  { id: "5", type: "expense", date: "2026-12-15", category: "ပို့ဆောင်ရေး", amount: 28000, description: "လမ်းခရီးစရိတ်" },
  { id: "6", type: "expense", date: "2026-11-28", category: "လျှပ်စစ်/ရေ/အင်တာနက်", amount: 72000, description: "လစဉ်ဘေလ်" }
];

const transactionCategories = {
  income: ["လစာ", "လုပ်ငန်းဝင်ငွေ", "အခြားဝင်ငွေ"],
  expense: ["ကားပြင်ဆင်စရိတ်", "ဆီဖိုး", "လမ်းကြေး", "ယာဉ်မောင်းကြေး", "စားစရိတ်", "အထွေထွေ"]
};

const legacyLocalData = {
  hasSavedData: localStorage.getItem(STORAGE_KEY) !== null
    || localStorage.getItem(SHAREHOLDERS_STORAGE_KEY) !== null
    || localStorage.getItem(ASSETS_STORAGE_KEY) !== null,
  transactions: loadTransactions(),
  shareholders: loadShareholders(),
  assets: loadAssets()
};
let transactions = isOnlineApp ? [] : legacyLocalData.transactions;
let shareholders = isOnlineApp ? [] : legacyLocalData.shareholders;
let assets = isOnlineApp ? [] : legacyLocalData.assets;
let currentRole = "admin";
let currentUsername = "";
let selectedAssetPhoto = "";
let selectedUserPhoto = "";
let selectedShareholderPhoto = "";
let pendingLegacyImport = null;
let cloudRefreshTimer = null;
let selectedTransactionMonth = null;

function loadTransactions() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : seedTransactions;
  } catch {
    return seedTransactions;
  }
}

function saveTransactions() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
}

function loadShareholders() {
  try {
    const saved = JSON.parse(localStorage.getItem(SHAREHOLDERS_STORAGE_KEY) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    localStorage.removeItem(SHAREHOLDERS_STORAGE_KEY);
    return [];
  }
}

function saveShareholders() {
  localStorage.setItem(SHAREHOLDERS_STORAGE_KEY, JSON.stringify(shareholders));
}

function loadAssets() {
  try {
    const saved = JSON.parse(localStorage.getItem(ASSETS_STORAGE_KEY) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    localStorage.removeItem(ASSETS_STORAGE_KEY);
    return [];
  }
}

function saveAssets() {
  localStorage.setItem(ASSETS_STORAGE_KEY, JSON.stringify(assets));
}

function loadUserPhotos() {
  try {
    return JSON.parse(localStorage.getItem(USER_PHOTOS_STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

function saveUserPhotos(photos) {
  localStorage.setItem(USER_PHOTOS_STORAGE_KEY, JSON.stringify(photos));
}

function readImageFile(file, maxSize = 900) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve("");
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return reject(new Error("JPEG, PNG or WebP photo only."));
    if (file.size > 8 * 1024 * 1024) return reject(new Error("Photo size must be 8 MB or less."));
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext("2d");
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.72));
      };
      image.onerror = () => reject(new Error("Photo could not be read."));
      image.src = reader.result;
    };
    reader.onerror = () => reject(new Error("Photo could not be read."));
    reader.readAsDataURL(file);
  });
}

async function apiRequest(path, { method = "GET", body, headers = {}, token } = {}) {
  const config = window.SUPABASE_CONFIG;
  if (!config?.url || !config?.publishableKey) {
    throw new Error("Supabase configuration မရှိပါ။");
  }

  const activeToken = token || getSavedCloudToken();
  const requestHeaders = {
    apikey: config.publishableKey,
    ...headers
  };
  if (activeToken) requestHeaders.Authorization = `Bearer ${activeToken}`;
  if (body !== undefined) requestHeaders["Content-Type"] = "application/json";

  const supabaseUrl = config.url.replace(/\/$/, "");
  let url;
  let fetchMethod = method;
  let fetchBody = body === undefined ? undefined : JSON.stringify(body);

  if (path === "auth/login") {
    url = `${supabaseUrl}/functions/v1/manage-users`;
    fetchMethod = "POST";
    fetchBody = JSON.stringify({
      action: "login",
      username: String(body.username || "").trim(),
      password: body.password
    });
  } else if (path === "auth/logout") {
    url = `${supabaseUrl}/auth/v1/logout`;
  } else if (path === "auth/status") {
    return { initialized: true };
  } else if (path === "auth/me") {
    url = `${supabaseUrl}/auth/v1/user`;
  } else if (path === "auth/bootstrap") {
    throw new Error("Supabase admin ကို SQL migration နှင့် Supabase Dashboard မှ အတည်ပြုပေးရန်လိုသည်။");
  } else if (path === "data") {
    url = `${supabaseUrl}/rest/v1/app_workspace?select=data,updated_at&id=eq.1`;
    if (method === "PUT") {
      url = `${supabaseUrl}/rest/v1/app_workspace?id=eq.1`;
      fetchMethod = "PATCH";
      requestHeaders.Prefer = "return=representation";
      fetchBody = JSON.stringify({
        data: {
          transactions: body.transactions,
          shareholders: body.shareholders,
          assets: body.assets,
          userPhotos: body.userPhotos || loadUserPhotos()
        },
        updated_at: new Date().toISOString()
      });
    }
  } else if (path === "users") {
    url = `${supabaseUrl}/rest/v1/profiles?select=id,email,display_name,role,created_at&role=eq.viewer&order=created_at.asc`;
    if (method === "POST") {
      url = `${supabaseUrl}/functions/v1/manage-users`;
      fetchBody = JSON.stringify({
        action: "create",
        email: body.username,
        password: body.password,
        displayName: body.username
      });
    }
  } else if (path.startsWith("users/")) {
    url = `${supabaseUrl}/functions/v1/manage-users`;
    fetchMethod = "POST";
    fetchBody = JSON.stringify({
      action: "delete",
      id: decodeURIComponent(path.slice("users/".length))
    });
  } else {
    throw new Error("မသိသော Supabase လုပ်ဆောင်ချက်ပါ။");
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), path === "auth/login" ? 12000 : 15000);
  let result;
  try {
    result = await fetch(url, {
      method: fetchMethod,
      headers: requestHeaders,
      credentials: "omit",
      cache: "no-store",
      body: fetchBody,
      signal: controller.signal
    });
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("ဝင်ရောက်မှု အချိန်ကျော်လွန်နေပါသည်။ အင်တာနက်ချိတ်ဆက်မှုကို စစ်ပြီး ထပ်ကြိုးစားပါ။");
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
  const responseBody = result.status === 204 ? null : await result.json().catch(() => null);
  if (!result.ok) {
    const message = responseBody?.msg || responseBody?.message || responseBody?.error || "တောင်းဆိုမှုကို လုပ်ဆောင်၍မရပါ။";
    if ((result.status === 401 || result.status === 403) && path !== "auth/login" && path !== "auth/logout" && getSavedCloudRefreshToken()) {
      const refreshedSession = await refreshCloudSession();
      return apiRequest(path, {
        method,
        body,
        headers,
        token: refreshedSession.token
      });
    }
    const error = new Error(message);
    error.status = result.status;
    throw error;
  }

  if (path === "auth/login") {
    const profile = await getSupabaseProfile(responseBody.access_token);
    return {
      token: responseBody.access_token,
      refreshToken: responseBody.refresh_token,
      role: profile.role,
      username: profile.display_name || profile.email
    };
  }
  if (path === "auth/me") {
    const profile = await getSupabaseProfile(activeToken);
    return { role: profile.role, username: profile.display_name || profile.email };
  }
  if (path === "data") {
    if (method === "PUT") return { ok: true };
    const row = Array.isArray(responseBody) ? responseBody[0] : null;
    return row ? safeNormalizeWorkspaceData(row.data || {}) : safeNormalizeWorkspaceData({});
  }
  if (path === "users") {
    if (method === "POST") return responseBody;
    return (responseBody || []).map(profile => ({
      id: profile.id,
      username: profile.display_name || profile.email,
      role: profile.role,
      createdAt: profile.created_at
    }));
  }
  if (path.startsWith("users/")) return responseBody;
  return responseBody;
}

async function getSupabaseProfile(token) {
  const config = window.SUPABASE_CONFIG;
  const supabaseUrl = config.url.replace(/\/$/, "");
  let userId = null;
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const decoded = JSON.parse(atob(payload + "=".repeat((4 - payload.length % 4) % 4)));
    userId = decoded.sub;
  } catch {
    userId = null;
  }

  if (!userId) {
    const userController = new AbortController();
    const userTimeout = window.setTimeout(() => userController.abort(), 8000);
    let userResult;
    try {
      userResult = await fetch(`${supabaseUrl}/auth/v1/user`, {
        headers: {
          apikey: config.publishableKey,
          Authorization: `Bearer ${token}`
        },
        cache: "no-store",
        signal: userController.signal
      });
    } catch (error) {
      if (error.name === "AbortError") throw new Error("အကောင့်အချက်အလက် ကြာမြင့်နေပါသည်။");
      throw error;
    } finally {
      window.clearTimeout(userTimeout);
    }
    const authUser = await userResult.json().catch(() => null);
    if (!userResult.ok || !authUser?.id) throw new Error("Supabase ဝင်ရောက်မှု မမှန်ကန်ပါ။");
    userId = authUser.id;
  }

  const profileController = new AbortController();
  const profileTimeout = window.setTimeout(() => profileController.abort(), 8000);
  let profileResult;
  try {
    profileResult = await fetch(`${supabaseUrl}/rest/v1/profiles?select=id,email,display_name,role,created_at&id=eq.${encodeURIComponent(userId)}`, {
      headers: {
        apikey: config.publishableKey,
        Authorization: `Bearer ${token}`
      },
      cache: "no-store",
      signal: profileController.signal
    });
  } catch (error) {
    if (error.name === "AbortError") throw new Error("အကောင့် role အချက်အလက် ကြာမြင့်နေပါသည်။");
    throw error;
  } finally {
    window.clearTimeout(profileTimeout);
  }
  const profiles = await profileResult.json().catch(() => []);
  if (!profileResult.ok || !Array.isArray(profiles) || !profiles[0]) {
    throw new Error("အကောင့်အား role သတ်မှတ်ထားခြင်းမရှိသေးပါ။");
  }
  return profiles[0];
}

async function persistWorkspace(nextTransactions, nextShareholders, nextAssets = assets) {
  if (isOnlineApp) {
    if (currentRole !== "admin") {
      alert("ကြည့်ရှုခွင့်သာရှိသည်။ စာရင်းပြင်ဆင်ခွင့်မရှိပါ။");
      return false;
    }
    try {
      const saved = await apiRequest("data", {
        method: "PUT",
        body: { transactions: nextTransactions, shareholders: nextShareholders, assets: nextAssets }
      });
      transactions = nextTransactions;
      shareholders = nextShareholders;
      assets = nextAssets;
      renderAll();
      return true;
    } catch (error) {
      if (error.status === 409) {
        try {
          await refreshCloudData();
        } catch (refreshError) {
          console.error("Could not refresh after a concurrent update.", refreshError);
        }
      }
      alert(error.message);
      return false;
    }
  }

  transactions = nextTransactions;
  shareholders = nextShareholders;
  assets = nextAssets;
  saveTransactions();
  saveShareholders();
  saveAssets();
  renderAll();
  return true;
}

async function refreshCloudData() {
  const data = await apiRequest("data");
  const serialized = JSON.stringify({ transactions: data.transactions, shareholders: data.shareholders, assets: data.assets });
  if (serialized !== JSON.stringify({ transactions, shareholders, assets })) {
    transactions = data.transactions;
    shareholders = data.shareholders;
    assets = data.assets || [];
    renderAll();
  }
  return data;
}

function applyRoleVisibility() {
  const isAdmin = currentRole === "admin";
  document.getElementById("openModal").classList.toggle("hidden", !isAdmin);
  document.getElementById("clearAllData").classList.toggle("hidden", !isAdmin);
  document.getElementById("usersNavItem").classList.toggle("hidden", !isOnlineApp || !isAdmin);
  document.getElementById("userRoleLabel").textContent = isAdmin ? "Admin" : "ကြည့်ရှုရန်သာ";
  document.getElementById("shareholderForm").classList.toggle("hidden", !isAdmin);
  document.getElementById("shareholderActionsHeader").classList.toggle("hidden", !isAdmin);
  document.getElementById("transactionActionsHeader").classList.toggle("hidden", !isAdmin);
  document.getElementById("assetForm").classList.toggle("hidden", !isAdmin);
  document.getElementById("assetActionsHeader").classList.toggle("hidden", !isAdmin);
}

function formatMoney(amount) {
  return `${Number(amount).toLocaleString("en-US")} Ks`;
}

function calculateNetIncome(grossIncome, gateFee) {
  return grossIncome - gateFee;
}

function calculateShareUnitValue(balance, totalShares) {
  return totalShares > 0 ? balance / totalShares : 0;
}

function calculateOwnershipValue(ownedShares) {
  return ownedShares * SHARE_UNIT_PRICE;
}

function calculateShareholderProfit(balance, totalShares, ownedShares) {
  return calculateShareUnitValue(balance, totalShares) * ownedShares;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getCurrentMonthKey() {
  return getLocalDateKey().slice(0, 7);
}

function getCurrentMonthTransactions() {
  return getTransactionsForMonth(getCurrentMonthKey());
}

function getTransactionsForMonth(monthKey) {
  return transactions.filter(item => item.date.startsWith(monthKey));
}

function getSortedTransactions(items = transactions) {
  return [...items].sort((a, b) => b.date.localeCompare(a.date));
}

function calculateTotals(items = transactions) {
  return items.reduce((totals, item) => {
    totals[item.type] += Number(item.amount);
    totals.count[item.type] += 1;
    return totals;
  }, { income: 0, expense: 0, count: { income: 0, expense: 0 } });
}

function renderDashboard() {
  const currentMonthTransactions = getCurrentMonthTransactions();
  const totals = calculateTotals(currentMonthTransactions);
  document.getElementById("totalIncome").textContent = formatMoney(totals.income);
  document.getElementById("totalExpense").textContent = formatMoney(totals.expense);
  document.getElementById("totalBalance").textContent = formatMoney(totals.income - totals.expense);
  document.getElementById("incomeCount").textContent = `စာရင်း ${totals.count.income} ခု`;
  document.getElementById("expenseCount").textContent = `စာရင်း ${totals.count.expense} ခု`;
  renderChart();
  renderCategories(currentMonthTransactions);
  renderRecent(currentMonthTransactions);
  renderReport();
  renderProfitShare();
}

function renderChart() {
  const yearSelect = document.getElementById("chartYear");
  const years = [...new Set(transactions.map(item => item.date.slice(0, 4)))].sort().reverse();
  const selected = yearSelect.value || years[0] || String(new Date().getFullYear());
  yearSelect.innerHTML = years.length
    ? years.map(year => `<option value="${year}" ${year === selected ? "selected" : ""}>${year}</option>`).join("")
    : `<option>${selected}</option>`;

  const monthly = Array.from({ length: 12 }, () => ({ income: 0, expense: 0, gateFee: 0 }));
  transactions.filter(item => item.date.startsWith(yearSelect.value)).forEach(item => {
    const month = Number(item.date.slice(5, 7)) - 1;
    const gateFee = Number(item.gateFee || 0);
    monthly[month][item.type] += Number(item.amount);
    if (item.type === "income") monthly[month].gateFee += gateFee;
  });
  const max = Math.max(...monthly.flatMap(item => [item.income, item.expense, item.gateFee]), 1);
  const labels = ["ဇန်", "ဖေ", "မတ်", "ဧ", "မေ", "ဇွန်", "ဇူ", "ဩ", "စက်", "အောက်", "နို", "ဒီ"];
  document.getElementById("barChart").innerHTML = `
    <div class="chart-grid"><i></i><i></i><i></i><i></i><i></i></div>
    <div class="chart-bars">${monthly.map((item, index) => `
      <div class="chart-column">
        <div class="bar income" style="height:${Math.max(2, item.income / max * 190)}px" title="${formatMoney(item.income)}"></div>
        <div class="bar expense" style="height:${Math.max(2, item.expense / max * 190)}px" title="${formatMoney(item.expense)}"></div>
        <div class="bar gate-fee" style="height:${Math.max(2, item.gateFee / max * 190)}px" title="${formatMoney(item.gateFee)}"></div>
        <span class="bar-label">${labels[index]}</span>
      </div>
    `).join("")}</div>
  `;
}

function renderCategories(items = transactions) {
  const expenses = items.filter(item => item.type === "expense");
  const categories = {};
  expenses.forEach(item => { categories[item.category] = (categories[item.category] || 0) + Number(item.amount); });
  const sorted = Object.entries(categories).sort((a, b) => b[1] - a[1]);
  const entries = sorted.slice(0, 5);
  const foodExpense = sorted.find(([name]) => name === "စားစရိတ်");
  if (foodExpense && !entries.some(([name]) => name === foodExpense[0])) entries.push(foodExpense);
  const visibleCategories = new Set(entries.map(([name]) => name));
  const otherAmount = sorted
    .filter(([name]) => !visibleCategories.has(name))
    .reduce((sum, [, amount]) => sum + amount, 0);
  if (otherAmount) entries.push(["အခြား", otherAmount]);
  const total = entries.reduce((sum, [, amount]) => sum + amount, 0);
  const colors = ["#198754", "#dc3545", "#20a66a", "#ef5b6a", "#16835a", "#bd2a37"];
  let offset = 0;
  const segments = entries.map(([, amount], index) => {
    const end = offset + amount / total * 100;
    const segment = `${colors[index % colors.length]} ${offset}% ${end}%`;
    offset = end;
    return segment;
  });
  const donutStyle = entries.length ? `conic-gradient(${segments.join(",")})` : "#ececf2";
  document.getElementById("categoryBreakdown").innerHTML = `
    <div class="category-overview">
      <div class="donut-chart" style="background:${donutStyle}">
        <div class="donut-center"><span>စုစုပေါင်း</span><strong>${formatMoney(total)}</strong></div>
      </div>
      <div class="category-legend">
        ${entries.map(([name, amount], index) => `
          <div class="category-legend-row">
            <span class="category-dot" style="--segment-color:${colors[index % colors.length]}"></span>
            <span class="category-name">${escapeHtml(name)}</span>
            <strong>${formatMoney(amount)}</strong>
          </div>
        `).join("") || '<p class="empty-note">ထွက်ငွေစာရင်း မရှိသေးပါ</p>'}
      </div>
    </div>
  `;
}

function transactionRow(item, includeActions = false, includeActionCell = true) {
  const sign = item.type === "income" ? "+" : "-";
  const details = item.type === "income"
    ? `ခရီးစဉ်: ${escapeHtml(item.tripFrom || "မထည့်ရသေး")} မှ ${escapeHtml(item.tripTo || "မထည့်ရသေး")} သို့ · ယာဉ်အမှတ်: ${escapeHtml(item.vehicleNo || "မထည့်ရသေး")} · ရငွေ ${formatMoney(item.grossIncome ?? item.amount)} · ဂိတ်ကြေး ${formatMoney(item.gateFee ?? 0)}${item.description ? ` — ${escapeHtml(item.description)}` : ""}`
    : `${escapeHtml(item.category)} <span style="color:#9aa4b2">— ${escapeHtml(item.description)}</span>`;
  return `<tr>
    <td>${item.date}</td>
    <td><span class="type-badge ${item.type}">${item.type === "income" ? "ဝင်ငွေ" : "ထွက်ငွေ"}</span></td>
    <td>${details}</td>
    <td class="amount-${item.type}">${sign}${formatMoney(item.amount)}</td>
    ${includeActions && currentRole === "admin"
      ? `<td><button class="action-btn edit" data-edit="${escapeHtml(item.id)}" onclick="openTransactionEdit(this.dataset.edit)" title="ပြင်မည်">✎</button><button class="action-btn delete" data-delete="${escapeHtml(item.id)}" title="ဖျက်မည်">🗑</button></td>`
      : includeActionCell ? "<td></td>" : ""}
  </tr>`;
}

function renderRecent(items = transactions) {
  document.getElementById("recentRows").innerHTML =
    getSortedTransactions(items).slice(0, 5).map(item => transactionRow(item, currentRole === "admin", currentRole === "admin")).join("") ||
    '<tr><td colspan="5" style="text-align:center;color:#7b8798">စာရင်း မရှိသေးပါ</td></tr>';
}

function renderTransactions() {
  const monthNames = ["ဇန်နဝါရီ", "ဖေဖော်ဝါရီ", "မတ်", "ဧပြီ", "မေ", "ဇွန်", "ဇူလိုင်", "သြဂုတ်", "စက်တင်ဘာ", "အောက်တိုဘာ", "နိုဝင်ဘာ", "ဒီဇင်ဘာ"];
  const currentMonth = getCurrentMonthKey();
  const monthKeys = [...new Set([
    currentMonth,
    ...transactions.map(item => item.date.slice(0, 7))
  ])].sort().reverse();
  if (!selectedTransactionMonth) selectedTransactionMonth = currentMonth;
  if (!monthKeys.includes(selectedTransactionMonth)) selectedTransactionMonth = currentMonth;
  const monthFilter = document.getElementById("transactionMonthFilter");
  monthFilter.innerHTML = monthKeys.map(monthKey => {
    const [year, month] = monthKey.split("-");
    return `<option value="${monthKey}" ${monthKey === selectedTransactionMonth ? "selected" : ""}>${monthNames[Number(month) - 1]} ${year}</option>`;
  }).join("");
  const [year, month] = selectedTransactionMonth.split("-");
  document.getElementById("transactionMonthLabel").textContent =
    `${monthNames[Number(month) - 1]} ${year}${selectedTransactionMonth === currentMonth ? " — လက်ရှိလစာရင်း" : " — လဟောင်းစာရင်း"}`;
  const monthTransactions = getTransactionsForMonth(selectedTransactionMonth);
  const search = document.getElementById("searchInput").value.trim().toLowerCase();
  const type = document.getElementById("typeFilter").value;
  const filtered = getSortedTransactions(monthTransactions).filter(item => {
    const matchesType = type === "all" || item.type === type;
    const haystack = `${item.category || ""} ${item.description || ""} ${item.date} ${item.vehicleNo || ""} ${item.tripFrom || ""} ${item.tripTo || ""}`.toLowerCase();
    return matchesType && haystack.includes(search);
  });
  document.getElementById("transactionRows").innerHTML =
    filtered.map(item => transactionRow(item, currentRole === "admin", currentRole === "admin")).join("") ||
    `<tr><td colspan="${currentRole === "admin" ? 5 : 4}" style="text-align:center;color:#7b8798">စာရင်း မရှိပါ</td></tr>`;
}

function renderReport() {
  const currentMonthTransactions = getCurrentMonthTransactions();
  const totals = calculateTotals(currentMonthTransactions);
  document.getElementById("reportCount").textContent = currentMonthTransactions.length;
  document.getElementById("averageIncome").textContent = formatMoney(totals.count.income ? totals.income / totals.count.income : 0);
  document.getElementById("averageExpense").textContent = formatMoney(totals.count.expense ? totals.expense / totals.count.expense : 0);

  const year = document.getElementById("chartYear").value || String(new Date().getFullYear());
  const monthly = Array.from({ length: 12 }, () => ({ income: 0, expense: 0 }));
  transactions.filter(item => item.date.startsWith(year)).forEach(item => {
    monthly[Number(item.date.slice(5, 7)) - 1][item.type] += Number(item.amount);
  });
  const names = ["ဇန်နဝါရီ", "ဖေဖော်ဝါရီ", "မတ်", "ဧပြီ", "မေ", "ဇွန်", "ဇူလိုင်", "သြဂုတ်", "စက်တင်ဘာ", "အောက်တိုဘာ", "နိုဝင်ဘာ", "ဒီဇင်ဘာ"];
  let balance = 0;
  document.getElementById("reportRows").innerHTML = monthly.map((item, index) => {
    balance += item.income - item.expense;
    return `<tr><td>${names[index]}</td><td class="amount-income">${formatMoney(item.income)}</td><td class="amount-expense">${formatMoney(item.expense)}</td><td>${formatMoney(balance)}</td></tr>`;
  }).join("");
}

function renderProfitShare() {
  const totals = calculateTotals();
  const balance = totals.income - totals.expense;
  const totalShares = shareholders.reduce((sum, shareholder) => sum + Number(shareholder.shares), 0);
  const shareUnitValue = calculateShareUnitValue(balance, totalShares);
  document.getElementById("profitShareBalance").textContent = formatMoney(balance);
  document.getElementById("shareholderCount").textContent = shareholders.length;
  document.getElementById("totalShareCount").textContent = totalShares.toLocaleString("en-US");
  document.getElementById("totalShareValue").textContent = `စုစုပေါင်းတန်ဖိုး ${formatMoney(calculateOwnershipValue(totalShares))}`;
  document.getElementById("shareUnitValue").textContent = formatMoney(shareUnitValue);
  document.getElementById("shareholderRows").innerHTML = shareholders.length
    ? shareholders.map((shareholder, index) => `
      <tr>
        <td>${index + 1}</td>
        <td>${shareholder.photo ? `<img class="shareholder-thumbnail" src="${escapeHtml(shareholder.photo)}" alt="${escapeHtml(shareholder.name)}">` : '<span class="shareholder-thumbnail-empty">No photo</span>'}</td>
        <td>${escapeHtml(shareholder.name)}</td>
        <td>${Number(shareholder.shares).toLocaleString("en-US")}</td>
        <td>${formatMoney(calculateOwnershipValue(Number(shareholder.shares)))}</td>
        <td>${formatMoney(shareUnitValue)}</td>
        <td class="amount-income">${formatMoney(calculateShareholderProfit(balance, totalShares, Number(shareholder.shares)))}</td>
        ${currentRole === "admin" ? `<td>
          <button class="action-btn edit" data-shareholder-edit="${escapeHtml(shareholder.id)}" title="ပြင်မည်">✎</button>
          <button class="action-btn delete" data-shareholder-delete="${escapeHtml(shareholder.id)}" title="ဖျက်မည်">🗑</button>
        </td>` : ""}
      </tr>
    `).join("")
    : `<tr><td colspan="${currentRole === "admin" ? 8 : 7}" class="shareholder-empty">ရှယ်ယာရှင်စာရင်း မရှိသေးပါ။</td></tr>`;

  renderShareholderProfitChart(balance, totalShares);
}

function renderShareholderProfitChart(balance, totalShares) {
  const chart = document.getElementById("shareholderProfitChart");
  if (!chart) return;

  if (!shareholders.length || totalShares <= 0) {
    chart.innerHTML = '<p class="empty-note">ရှယ်ယာရှင် သို့မဟုတ် ရှယ်ယာအရေအတွက် မရှိသေးပါ</p>';
    return;
  }

  const rows = shareholders.map((shareholder, index) => ({
    name: shareholder.name,
    shares: Number(shareholder.shares),
    profit: Math.max(0, calculateShareholderProfit(balance, totalShares, Number(shareholder.shares))),
    color: ["#198754", "#dc3545", "#20a66a", "#ef5b6a", "#16835a", "#bd2a37"][index % 6]
  }));
  const maxProfit = Math.max(...rows.map(row => row.profit), 1);

  chart.innerHTML = rows.map(row => {
    const width = Math.max(row.profit > 0 ? 3 : 0, row.profit / maxProfit * 100);
    return `
      <div class="shareholder-profit-row">
        <div class="shareholder-profit-label">
          <span>${escapeHtml(row.name)}</span>
          <strong>${formatMoney(row.profit)}</strong>
        </div>
        <div class="shareholder-profit-track" aria-label="${escapeHtml(row.name)}: ${formatMoney(row.profit)}">
          <span style="width:${width}%;background:${row.color}"></span>
        </div>
        <small>${row.shares.toLocaleString("en-US")} စု</small>
      </div>
    `;
  }).join("");
}

function renderAssets() {
  const totalValue = assets.reduce((sum, asset) => sum + Number(asset.value), 0);
  document.getElementById("assetCount").textContent = assets.length.toLocaleString("en-US");
  document.getElementById("assetTotalValue").textContent = formatMoney(totalValue);
  document.getElementById("assetRows").innerHTML = assets.length
    ? assets.map((asset, index) => `
      <tr>
        <td data-label="စဉ်">${index + 1}</td>
        <td data-label="ဓာတ်ပုံ">${asset.photo ? `<img class="asset-thumbnail" src="${escapeHtml(asset.photo)}" alt="${escapeHtml(asset.name)}">` : '<span class="asset-thumbnail-empty">No photo</span>'}</td>
        <td data-label="ကားအမှတ်">${escapeHtml(asset.vehicleNo)}</td>
        <td data-label="ကားအမည်">${escapeHtml(asset.name)}</td>
        <td data-label="တန်ဖိုး">${formatMoney(Number(asset.value))}</td>
        <td data-label="ဝယ်သည့်နေ့">${escapeHtml(asset.purchaseDate)}</td>
        <td data-label="မှတ်ချက်">${escapeHtml(asset.note || "")}</td>
        ${currentRole === "admin" ? `<td>
          <button class="action-btn edit" data-asset-edit="${escapeHtml(asset.id)}" title="ပြင်မည်">✎</button>
          <button class="action-btn delete" data-asset-delete="${escapeHtml(asset.id)}" title="ဖျက်မည်">🗑</button>
        </td>` : ""}
      </tr>
    `).join("")
    : `<tr><td colspan="${currentRole === "admin" ? 8 : 7}" class="asset-empty">ပိုင်ဆိုင်မှုစာရင်း မရှိသေးပါ။</td></tr>`;
}

function resetAssetForm() {
  const form = document.getElementById("assetForm");
  form.reset();
  selectedAssetPhoto = "";
  document.getElementById("assetPhotoPreview").innerHTML = "Photo preview";
  document.getElementById("assetId").value = "";
  document.getElementById("assetVehicleNo").setCustomValidity("");
  document.getElementById("assetName").setCustomValidity("");
  document.getElementById("assetValue").setCustomValidity("");
  document.getElementById("assetPurchaseDate").setCustomValidity("");
  document.getElementById("saveAsset").textContent = "ပိုင်ဆိုင်မှုထည့်မည်";
  document.getElementById("cancelAssetEdit").classList.add("hidden");
}

function populateShareOptions(selectedShares = "") {
  const input = document.getElementById("shareholderShares");
  input.value = selectedShares === null || selectedShares === undefined ? "" : String(selectedShares);
}

function updateOwnershipValuePreview() {
  const shares = Number(document.getElementById("shareholderShares").value) || 0;
  document.getElementById("selectedShareValue").textContent = formatMoney(calculateOwnershipValue(shares));
}

function resetShareholderForm() {
  const form = document.getElementById("shareholderForm");
  form.reset();
  selectedShareholderPhoto = "";
  document.getElementById("shareholderPhotoPreview").innerHTML = "Photo preview";
  document.getElementById("shareholderId").value = "";
  document.getElementById("shareholderName").setCustomValidity("");
  document.getElementById("shareholderShares").setCustomValidity("");
  populateShareOptions();
  updateOwnershipValuePreview();
  document.getElementById("saveShareholder").textContent = "ရှယ်ယာရှင်ထည့်မည်";
  document.getElementById("cancelShareholderEdit").classList.add("hidden");
}

function switchView(view) {
  if (view === "users" && currentRole !== "admin") return;
  const views = { dashboard: "dashboardView", transactions: "transactionsView", report: "reportView", profitShare: "profitShareView", assets: "assetsView", users: "usersView" };
  const titles = { dashboard: "Dashboard", transactions: "ငွေစာရင်း", report: "အစီရင်ခံစာ", profitShare: "အမြတ်ခွဲဝေမှု", assets: "ပိုင်ဆိုင်မှုစာရင်း", users: "အသုံးပြုသူအကောင့်များ" };
  Object.entries(views).forEach(([key, id]) => document.getElementById(id).classList.toggle("hidden", key !== view));
  document.querySelectorAll(".nav-item").forEach(button => button.classList.toggle("active", button.dataset.view === view));
  document.getElementById("pageTitle").textContent = titles[view];
  if (view === "transactions") renderTransactions();
  if (view === "report") renderReport();
  if (view === "profitShare") renderProfitShare();
  if (view === "assets") renderAssets();
  if (view === "users") renderUsers();
}

async function renderUsers() {
  try {
    const users = await apiRequest("users");
    const photos = loadUserPhotos();
    document.getElementById("userRows").innerHTML = users.map(user => `
      <tr>
        <td>${photos[user.username] ? `<img class="user-thumbnail" src="${escapeHtml(photos[user.username])}" alt="${escapeHtml(user.username)}">` : '<span class="user-thumbnail-empty">No photo</span>'}</td>
        <td>${escapeHtml(user.username)}</td>
        <td>${user.role === "admin" ? "Admin" : "ကြည့်ရှုရန်သာ"}</td>
        <td><span class="status-badge ${navigator.onLine && currentUsername === user.username ? "online" : "offline"}">${navigator.onLine && currentUsername === user.username ? "ONLINE" : "OFFLINE"}</span></td>
        <td>${new Date(user.createdAt).toLocaleDateString("my-MM")}</td>
          <td>${user.role === "viewer" ? `<button class="action-btn delete" data-user-delete="${escapeHtml(user.id)}" title="အကောင့်ဖျက်မည်">🗑</button>` : "—"}</td>
      </tr>
    `).join("") || '<tr><td colspan="6" class="shareholder-empty">အသုံးပြုသူအကောင့် မရှိသေးပါ။</td></tr>';
  } catch (error) {
    document.getElementById("userRows").innerHTML = `<tr><td colspan="6" class="shareholder-empty">${escapeHtml(error.message)}</td></tr>`;
  }
}

function populateCategories(type, selectedCategory) {
  const categorySelect = document.getElementById("category");
  const categories = [...transactionCategories[type]];
  if (selectedCategory && !categories.includes(selectedCategory)) categories.push(selectedCategory);
  categorySelect.replaceChildren(...categories.map(category => {
    const option = document.createElement("option");
    option.value = category;
    option.textContent = category;
    return option;
  }));
  categorySelect.value = selectedCategory || categories[0];
}

function updateIncomePreview() {
  const gross = Number(document.getElementById("grossIncome").value) || 0;
  const gateFee = Number(document.getElementById("gateFee").value) || 0;
  document.getElementById("gateFee").setCustomValidity("");
  document.getElementById("netIncome").value = formatMoney(calculateNetIncome(gross, gateFee));
}

function updateFormFields(type, selectedCategory) {
  const isIncome = type === "income";
  document.getElementById("incomeFields").classList.toggle("hidden", !isIncome);
  document.getElementById("expenseFields").classList.toggle("hidden", isIncome);
  document.querySelectorAll("#incomeFields input, #incomeFields select").forEach(input => {
    input.disabled = !isIncome;
  });
  document.getElementById("vehicleNo").required = isIncome;
  document.getElementById("tripFrom").required = isIncome;
  document.getElementById("tripTo").required = isIncome;
  document.getElementById("grossIncome").required = isIncome;
  document.getElementById("gateFee").required = isIncome;
  document.querySelectorAll("#expenseFields input, #expenseFields select").forEach(input => {
    input.disabled = isIncome;
  });
  if (!isIncome) populateCategories(type, selectedCategory);
  updateIncomePreview();
}

function openModal(item = null) {
  document.getElementById("modalTitle").textContent = item ? "ငွေစာရင်းပြင်မည်" : "ငွေစာရင်းထည့်မည်";
  document.getElementById("editId").value = item?.id || "";
  const type = item?.type || "income";
  document.getElementById("type").value = type;
  updateFormFields(type, item?.category);
  document.getElementById("date").value = item?.date || getLocalDateKey();
  document.getElementById("vehicleNo").value = item?.vehicleNo || "";
  document.getElementById("tripFrom").value = item?.tripFrom || "";
  document.getElementById("tripTo").value = item?.tripTo || "";
  document.getElementById("grossIncome").value = item?.grossIncome ?? (type === "income" ? item?.amount || "" : "");
  document.getElementById("gateFee").value = item?.gateFee ?? 0;
  document.getElementById("category").value = item?.category || transactionCategories.expense[0];
  document.getElementById("amount").value = type === "expense" ? item?.amount || "" : "";
  document.getElementById("description").value = type === "expense" ? item?.description || "" : "";
  document.getElementById("incomeNote").value = type === "income" ? item?.description || "" : "";
  document.getElementById("amount").setCustomValidity("");
  document.getElementById("description").setCustomValidity("");
  document.getElementById("gateFee").setCustomValidity("");
  updateIncomePreview();
  document.getElementById("modalBackdrop").classList.remove("hidden");
  document.getElementById(type === "income" ? "vehicleNo" : "amount").focus();
}

function closeModal() {
  document.getElementById("modalBackdrop").classList.add("hidden");
  document.getElementById("transactionForm").reset();
}

document.querySelectorAll(".nav-item").forEach(button => button.addEventListener("click", () => switchView(button.dataset.view)));
document.querySelectorAll("[data-view-link]").forEach(button => button.addEventListener("click", () => switchView(button.dataset.viewLink)));
document.getElementById("openModal").addEventListener("click", () => openModal());
document.getElementById("themeToggle").addEventListener("click", () => {
  const nextTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  setTheme(nextTheme);
});
document.getElementById("closeModal").addEventListener("click", closeModal);
document.getElementById("cancelModal").addEventListener("click", closeModal);
document.getElementById("type").addEventListener("change", event => updateFormFields(event.target.value));
document.getElementById("grossIncome").addEventListener("input", updateIncomePreview);
document.getElementById("gateFee").addEventListener("input", updateIncomePreview);
document.getElementById("amount").addEventListener("input", event => {
  event.target.setCustomValidity(Number(event.target.value) > 0 ? "" : "ငွေပမာဏသည် ၀ ထက်ကြီးရမည်။");
});
document.getElementById("description").addEventListener("input", event => {
  event.target.setCustomValidity(event.target.value.trim() ? "" : "ဖော်ပြချက် ထည့်ပေးပါ။");
});
document.getElementById("modalBackdrop").addEventListener("click", event => {
  if (event.target === event.currentTarget) closeModal();
});
document.getElementById("chartYear").addEventListener("change", () => { renderChart(); renderReport(); });
document.getElementById("searchInput").addEventListener("input", renderTransactions);
document.getElementById("typeFilter").addEventListener("change", renderTransactions);
function handleTransactionMonthChange(event) {
  selectedTransactionMonth = event.target.value;
  renderTransactions();
}
document.getElementById("transactionMonthFilter").addEventListener("change", handleTransactionMonthChange);
document.getElementById("transactionMonthFilter").addEventListener("input", handleTransactionMonthChange);
document.getElementById("shareholderForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (currentRole !== "admin") return;
  const id = document.getElementById("shareholderId").value;
  const nameInput = document.getElementById("shareholderName");
  const sharesInput = document.getElementById("shareholderShares");
  const name = nameInput.value.trim();
  const shares = Number(sharesInput.value);
  nameInput.setCustomValidity(name ? "" : "ရှယ်ယာရှင်အမည် ဖြည့်ပါ။");
  sharesInput.setCustomValidity(Number.isFinite(shares) && shares > 0 ? "" : "ပိုင်ဆိုင်သော ရှယ်ယာအရေအတွက်ကို သုညထက်ကြီးအောင် ထည့်ပါ။");
  if (!event.currentTarget.checkValidity()) {
    event.currentTarget.reportValidity();
    return;
  }
  const shareholder = {
    id: id || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())),
    name,
    shares,
    photo: selectedShareholderPhoto
  };
  const nextShareholders = id
    ? shareholders.map(item => item.id === id ? shareholder : item)
    : [...shareholders, shareholder];
  if (await persistWorkspace(transactions, nextShareholders)) resetShareholderForm();
});

document.getElementById("cancelShareholderEdit").addEventListener("click", resetShareholderForm);
document.getElementById("shareholderPhoto").addEventListener("change", async event => {
  try {
    selectedShareholderPhoto = await readImageFile(event.target.files[0], 500);
    document.getElementById("shareholderPhotoPreview").innerHTML = selectedShareholderPhoto
      ? `<img src="${escapeHtml(selectedShareholderPhoto)}" alt="ရှယ်ယာရှင်ဓာတ်ပုံ">`
      : "Photo preview";
  } catch (error) {
    event.target.value = "";
    alert(error.message);
  }
});
document.getElementById("shareholderName").addEventListener("input", event => event.target.setCustomValidity(""));
document.getElementById("shareholderShares").addEventListener("change", event => {
  event.target.setCustomValidity("");
  updateOwnershipValuePreview();
});
document.getElementById("shareholderRows").addEventListener("click", async event => {
  if (currentRole !== "admin") return;
  const editButton = event.target.closest("[data-shareholder-edit]");
  const deleteButton = event.target.closest("[data-shareholder-delete]");
  if (editButton) {
    const shareholder = shareholders.find(item => String(item.id) === String(editButton.dataset.shareholderEdit));
    if (!shareholder) return;
    openShareholderEdit(shareholder);
  }
  if (deleteButton) {
    const shareholder = shareholders.find(item => String(item.id) === String(deleteButton.dataset.shareholderDelete));
    if (!shareholder || !confirm(`"${shareholder.name}" ကို ရှယ်ယာရှင်စာရင်းမှ ဖျက်မလား။`)) return;
    const nextShareholders = shareholders.filter(item => String(item.id) !== String(shareholder.id));
    if (await persistWorkspace(transactions, nextShareholders)
      && String(document.getElementById("shareholderId").value) === String(shareholder.id)) resetShareholderForm();
  }
});

document.getElementById("assetForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (currentRole !== "admin") return;
  const vehicleNoInput = document.getElementById("assetVehicleNo");
  const nameInput = document.getElementById("assetName");
  const valueInput = document.getElementById("assetValue");
  const dateInput = document.getElementById("assetPurchaseDate");
  const vehicleNo = vehicleNoInput.value.trim();
  const name = nameInput.value.trim();
  const value = Number(valueInput.value);
  vehicleNoInput.setCustomValidity(vehicleNo ? "" : "ကားအမှတ် ဖြည့်ပါ။");
  nameInput.setCustomValidity(name ? "" : "ကားအမည်/အမျိုးအစား ဖြည့်ပါ။");
  valueInput.setCustomValidity(Number.isFinite(value) && value > 0 ? "" : "တန်ဖိုးကို သုညထက်ကြီးအောင် ထည့်ပါ။");
  dateInput.setCustomValidity(dateInput.value ? "" : "ဝယ်ယူသည့်နေ့ ရွေးပါ။");
  if (!event.currentTarget.checkValidity()) {
    event.currentTarget.reportValidity();
    return;
  }

  const id = document.getElementById("assetId").value;
  const asset = {
    id: id || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())),
    vehicleNo,
    name,
    value,
    purchaseDate: dateInput.value,
    note: document.getElementById("assetNote").value.trim(),
    photo: selectedAssetPhoto
  };
  const nextAssets = id
    ? assets.map(item => String(item.id) === String(id) ? asset : item)
    : [...assets, asset];
  if (await persistWorkspace(transactions, shareholders, nextAssets)) resetAssetForm();
});

document.getElementById("cancelAssetEdit").addEventListener("click", resetAssetForm);

document.getElementById("assetPhoto").addEventListener("change", async event => {
  try {
    selectedAssetPhoto = await readImageFile(event.target.files[0]);
    document.getElementById("assetPhotoPreview").innerHTML = selectedAssetPhoto
      ? `<img src="${escapeHtml(selectedAssetPhoto)}" alt="ကားဓာတ်ပုံ">`
      : "Photo preview";
  } catch (error) {
    event.target.value = "";
    alert(error.message);
  }
});
document.getElementById("assetRows").addEventListener("click", async event => {
  if (currentRole !== "admin") return;
  const editButton = event.target.closest("[data-asset-edit]");
  const deleteButton = event.target.closest("[data-asset-delete]");
  if (editButton) {
    const asset = assets.find(item => String(item.id) === String(editButton.dataset.assetEdit));
    if (!asset) return;
    openAssetEdit(asset);
  }
  if (deleteButton) {
    const asset = assets.find(item => String(item.id) === String(deleteButton.dataset.assetDelete));
    if (!asset || !confirm(`ကားအမှတ် "${asset.vehicleNo}" ကို ပိုင်ဆိုင်မှုစာရင်းမှ ဖျက်မလား။`)) return;
    const nextAssets = assets.filter(item => String(item.id) !== String(asset.id));
    if (await persistWorkspace(transactions, shareholders, nextAssets)
      && String(document.getElementById("assetId").value) === String(asset.id)) resetAssetForm();
  }
});

document.getElementById("transactionForm").onsubmit = async event => {
  event.preventDefault();
  if (currentRole !== "admin") return;
  const id = document.getElementById("editId").value;
  const type = document.getElementById("type").value;
  if (type === "expense") {
    const amountInput = document.getElementById("amount");
    const descriptionInput = document.getElementById("description");
    const amount = Number(amountInput.value);
    const description = descriptionInput.value.trim();
    amountInput.setCustomValidity(amount > 0 ? "" : "ငွေပမာဏသည် ၀ ထက်ကြီးရမည်။");
    descriptionInput.setCustomValidity(description ? "" : "ဖော်ပြချက် ထည့်ပေးပါ။");
  }
  if (!event.currentTarget.checkValidity()) {
    event.currentTarget.reportValidity();
    return;
  }
  const item = {
    id: id || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())),
    type,
    date: document.getElementById("date").value,
  };
  if (type === "income") {
    item.vehicleNo = document.getElementById("vehicleNo").value.trim();
    item.tripFrom = document.getElementById("tripFrom").value.trim();
    item.tripTo = document.getElementById("tripTo").value.trim();
    item.grossIncome = Number(document.getElementById("grossIncome").value);
    item.gateFee = Number(document.getElementById("gateFee").value);
    if (item.gateFee > item.grossIncome) {
      document.getElementById("gateFee").setCustomValidity("ဂိတ်ကြေးသည် ရငွေထက် မများရပါ။");
      document.getElementById("gateFee").reportValidity();
      return;
    }
    document.getElementById("gateFee").setCustomValidity("");
    item.amount = calculateNetIncome(item.grossIncome, item.gateFee);
    item.category = "ကားဝင်ငွေ";
    item.description = document.getElementById("incomeNote").value.trim();
  } else {
    item.category = document.getElementById("category").value;
    item.amount = Number(document.getElementById("amount").value);
    item.description = document.getElementById("description").value.trim();
  }
  const nextTransactions = id
    ? transactions.map(transaction => String(transaction.id) === String(id) ? item : transaction)
    : [...transactions, item];
  if (await persistWorkspace(nextTransactions, shareholders)) closeModal();
};

async function handleTransactionRowClick(event) {
  if (currentRole !== "admin") return;
  const editButton = event.target.closest("[data-edit]");
  const deleteButton = event.target.closest("[data-delete]");
  if (editButton) {
    const item = transactions.find(transaction => String(transaction.id) === String(editButton.dataset.edit));
    if (item) openModal(item);
  }
  if (deleteButton) {
    if (confirm("ဤစာရင်းကို ဖျက်မလား။")) {
      const nextTransactions = transactions.filter(transaction => String(transaction.id) !== String(deleteButton.dataset.delete));
      await persistWorkspace(nextTransactions, shareholders);
    }
  }
}
document.getElementById("recentRows").addEventListener("click", handleTransactionRowClick);
document.getElementById("transactionRows").addEventListener("click", handleTransactionRowClick);

document.addEventListener("pointerdown", event => {
  const editButton = event.target.closest("[data-edit]");
  if (editButton) {
    event.preventDefault();
    openTransactionEdit(editButton.dataset.edit);
    return;
  }
  const shareholderEditButton = event.target.closest("[data-shareholder-edit]");
  if (shareholderEditButton) {
    event.preventDefault();
    const shareholder = shareholders.find(item => String(item.id) === String(shareholderEditButton.dataset.shareholderEdit));
    if (shareholder) openShareholderEdit(shareholder);
    return;
  }
  const assetEditButton = event.target.closest("[data-asset-edit]");
  if (assetEditButton) {
    event.preventDefault();
    const asset = assets.find(item => String(item.id) === String(assetEditButton.dataset.assetEdit));
    if (asset) openAssetEdit(asset);
  }
});

function openTransactionEdit(id) {
  const item = transactions.find(transaction => String(transaction.id) === String(id));
  if (item) openModal(item);
}

function openShareholderEdit(shareholder) {
  populateShareOptions(shareholder.shares);
  document.getElementById("shareholderId").value = shareholder.id;
  document.getElementById("shareholderName").value = shareholder.name;
  document.getElementById("shareholderShares").value = shareholder.shares;
  selectedShareholderPhoto = shareholder.photo || "";
  document.getElementById("shareholderPhotoPreview").innerHTML = selectedShareholderPhoto
    ? `<img src="${escapeHtml(selectedShareholderPhoto)}" alt="${escapeHtml(shareholder.name)}">`
    : "Photo preview";
  document.getElementById("saveShareholder").textContent = "ပြင်ဆင်မှုသိမ်းမည်";
  document.getElementById("cancelShareholderEdit").classList.remove("hidden");
  document.getElementById("shareholderName").focus();
}

function openAssetEdit(asset) {
  document.getElementById("assetId").value = asset.id;
  document.getElementById("assetVehicleNo").value = asset.vehicleNo;
  document.getElementById("assetName").value = asset.name;
  document.getElementById("assetValue").value = asset.value;
  document.getElementById("assetPurchaseDate").value = asset.purchaseDate;
  document.getElementById("assetNote").value = asset.note || "";
  selectedAssetPhoto = asset.photo || "";
  document.getElementById("assetPhotoPreview").innerHTML = selectedAssetPhoto
    ? `<img src="${escapeHtml(selectedAssetPhoto)}" alt="ကားဓာတ်ပုံ">`
    : "Photo preview";
  document.getElementById("saveAsset").textContent = "ပြင်ဆင်မှုသိမ်းမည်";
  document.getElementById("cancelAssetEdit").classList.remove("hidden");
  document.getElementById("assetVehicleNo").focus();
}

function exportTransactionsCsv() {
  const header = ["ရက်စွဲ", "အမျိုးအစား", "ခရီးစဉ်မှ", "ခရီးစဉ်သို့", "ယာဉ်အမှတ်", "ကဏ္ဍ", "ရငွေ", "ဂိတ်ကြေး", "အသားတင်ရငွေ/ထွက်ငွေ", "ဖော်ပြချက်"];
  const rows = getSortedTransactions().map(item => [
    item.date,
    item.type === "income" ? "ဝင်ငွေ" : "ထွက်ငွေ",
    item.type === "income" ? item.tripFrom || "" : "",
    item.type === "income" ? item.tripTo || "" : "",
    item.type === "income" ? item.vehicleNo || "" : "",
    item.category || "",
    item.type === "income" ? item.grossIncome ?? item.amount : "",
    item.type === "income" ? item.gateFee ?? 0 : "",
    item.amount,
    item.description || ""
  ]);
  const csv = [header, ...rows].map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\n");
  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `income-expense-${new Date().toISOString().slice(0, 10)}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

function exportDataBackup() {
  const backup = {
    version: 1,
    exportedAt: new Date().toISOString(),
    transactions,
    shareholders,
    assets
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `income-expense-backup-${new Date().toISOString().slice(0, 10)}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

document.getElementById("exportCsv").addEventListener("click", exportTransactionsCsv);
document.getElementById("dashboardExport").addEventListener("click", exportTransactionsCsv);
document.getElementById("exportBackup").addEventListener("click", exportDataBackup);
document.getElementById("clearAllData").addEventListener("click", async () => {
  if (currentRole !== "admin") return;
  if (transactions.length === 0) {
    alert("ဖျက်ရန် စာရင်းမရှိပါ။");
    return;
  }
  if (!confirm(`စာရင်း ${transactions.length} ခုကို အပြီးအပိုင် ဖျက်မလား။\nဖျက်ပြီးနောက် ပြန်လည်ရယူ၍ မရပါ။`)) return;
  if (await persistWorkspace([], shareholders)) {
    document.getElementById("searchInput").value = "";
    document.getElementById("typeFilter").value = "all";
    alert("စာရင်းအားလုံး ဖျက်ပြီးပါပြီ။");
  }
});

function renderAll() {
  renderDashboard();
  renderTransactions();
  renderAssets();
}

function scheduleMonthlyRefresh() {
  const now = new Date();
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 1);
  window.setTimeout(() => {
    selectedTransactionMonth = getCurrentMonthKey();
    renderAll();
    scheduleMonthlyRefresh();
  }, nextMonth.getTime() - now.getTime());
}

function setTheme(theme) {
  const isDark = theme === "dark";
  document.documentElement.dataset.theme = isDark ? "dark" : "light";
  localStorage.setItem(THEME_STORAGE_KEY, isDark ? "dark" : "light");
  const button = document.getElementById("themeToggle");
  button.querySelector(".theme-icon").textContent = isDark ? "☀" : "☾";
  button.querySelector(".theme-label").textContent = isDark ? "အလင်း" : "အမှောင်";
  button.setAttribute("aria-label", isDark ? "အလင်းပုံစံ ပြောင်းရန်" : "အမှောင်ပုံစံ ပြောင်းရန်");
}

function bytesToHex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

async function derivePasswordHash(password, saltHex) {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: hexToBytes(saltHex),
      iterations: 150000,
      hash: "SHA-256"
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(derivedBits));
}

function showAuthError(elementId, message) {
  const error = document.getElementById(elementId);
  error.textContent = message;
  error.classList.remove("hidden");
}

function hideAuthError(elementId) {
  document.getElementById(elementId).classList.add("hidden");
}

function setSyncStatus(message, isError = false) {
  const status = document.getElementById("syncStatus");
  status.textContent = message;
  status.classList.toggle("hidden", !message);
  status.classList.toggle("error", isError);
}

function updateConnectionStatus() {
  const status = document.getElementById("connectionStatus");
  if (!status) return;
  const isOnline = navigator.onLine;
  status.textContent = isOnline ? "ONLINE" : "OFFLINE";
  status.classList.toggle("online", isOnline);
  status.classList.toggle("offline", !isOnline);
  status.title = isOnline ? "အင်တာနက် ချိတ်ဆက်ထားသည်" : "အင်တာနက် မရရှိပါ";
}

function unlockApp(username, role = "admin") {
  currentRole = role;
  currentUsername = username;
  if (!isOnlineApp) localStorage.setItem(SESSION_STORAGE_KEY, "active");
  document.getElementById("authScreen").classList.add("hidden");
  document.querySelector(".app-shell").classList.remove("hidden");
  document.querySelectorAll(".sidebar-footer strong").forEach(element => {
    element.textContent = username;
  });
  document.querySelector(".user-avatar").textContent = username.slice(0, 1).toUpperCase();
  applyRoleVisibility();
  renderAll();
}

function getSavedCloudToken() {
  return localStorage.getItem(CLOUD_SESSION_KEY) || sessionStorage.getItem(CLOUD_SESSION_KEY);
}

function getSavedCloudRefreshToken() {
  return localStorage.getItem(CLOUD_REFRESH_TOKEN_KEY) || sessionStorage.getItem(CLOUD_REFRESH_TOKEN_KEY);
}

function saveCloudToken(token, remember) {
  localStorage.removeItem(CLOUD_SESSION_KEY);
  sessionStorage.removeItem(CLOUD_SESSION_KEY);
  (remember ? localStorage : sessionStorage).setItem(CLOUD_SESSION_KEY, token);
}

function saveCloudRefreshToken(token, remember) {
  localStorage.removeItem(CLOUD_REFRESH_TOKEN_KEY);
  sessionStorage.removeItem(CLOUD_REFRESH_TOKEN_KEY);
  if (token) (remember ? localStorage : sessionStorage).setItem(CLOUD_REFRESH_TOKEN_KEY, token);
}

function clearSavedCloudToken() {
  localStorage.removeItem(CLOUD_SESSION_KEY);
  sessionStorage.removeItem(CLOUD_SESSION_KEY);
  localStorage.removeItem(CLOUD_REFRESH_TOKEN_KEY);
  sessionStorage.removeItem(CLOUD_REFRESH_TOKEN_KEY);
  localStorage.removeItem(CLOUD_PROFILE_KEY);
}

async function refreshCloudSession() {
  const config = window.SUPABASE_CONFIG;
  const refreshToken = getSavedCloudRefreshToken();
  if (!refreshToken) throw new Error("Cloud session ကို ပြန်လည်သက်တမ်းတိုး၍ မရပါ။ ထပ်မံဝင်ရောက်ပါ။");

  const result = await fetch(`${config.url.replace(/\/$/, "")}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: {
      apikey: config.publishableKey,
      "Content-Type": "application/json"
    },
    credentials: "omit",
    cache: "no-store",
    body: JSON.stringify({ refresh_token: refreshToken })
  });
  const responseBody = await result.json().catch(() => null);
  if (!result.ok || !responseBody?.access_token) {
    const error = new Error(responseBody?.msg || responseBody?.message || responseBody?.error || "Cloud session ကို ပြန်လည်သက်တမ်းတိုး၍ မရပါ။");
    error.status = result.status;
    throw error;
  }

  const remember = Boolean(localStorage.getItem(CLOUD_SESSION_KEY));
  saveCloudToken(responseBody.access_token, remember);
  saveCloudRefreshToken(responseBody.refresh_token || refreshToken, remember);
  return {
    token: responseBody.access_token,
    refreshToken: responseBody.refresh_token || refreshToken
  };
}

function getJwtExpiry(token) {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const decoded = JSON.parse(atob(payload + "=".repeat((4 - payload.length % 4) % 4)));
    return Number(decoded.exp) * 1000;
  } catch {
    return 0;
  }
}

function showLoginScreen() {
  document.querySelector(".app-shell").classList.add("hidden");
  document.getElementById("authScreen").classList.remove("hidden");
  document.getElementById("setupForm").classList.add("hidden");
  document.getElementById("loginForm").classList.remove("hidden");
  document.getElementById("authSubtitle").textContent = "Cloud အကောင့်ဖြင့် ဝင်ရောက်ပါ";
  document.getElementById("loginUsername").value = "";
  document.getElementById("loginPassword").value = "";
  document.getElementById("loginUsername").focus();
}

function initializeAuth() {
  const accountJson = localStorage.getItem(ACCOUNT_STORAGE_KEY);
  const setupForm = document.getElementById("setupForm");
  const loginForm = document.getElementById("loginForm");

  document.querySelector(".app-shell").classList.add("hidden");
  document.getElementById("authScreen").classList.remove("hidden");

  if (!accountJson) {
    document.getElementById("authSubtitle").textContent = "ပထမဆုံးအကောင့် စတင်သတ်မှတ်ခြင်း";
    setupForm.classList.remove("hidden");
  } else {
    document.getElementById("authSubtitle").textContent = "သင့်အကောင့်ဖြင့် ဝင်ရောက်ပါ";
    loginForm.classList.remove("hidden");
  }

  if (accountJson && localStorage.getItem(SESSION_STORAGE_KEY) === "active") {
    const account = JSON.parse(accountJson);
    unlockApp(account.username);
  }
}

function normalizeWorkspaceData(data) {
  if (!data || !Array.isArray(data.transactions) || !Array.isArray(data.shareholders)) {
    throw new Error("အရန်ဖိုင်တွင် စာရင်းပုံစံ မမှန်ကန်ပါ။");
  }

  if (data.transactions.some(item => !item || typeof item !== "object")
    || data.shareholders.some(item => !item || typeof item !== "object")
    || (data.assets !== undefined && (!Array.isArray(data.assets) || data.assets.some(item => !item || typeof item !== "object")))) {
    throw new Error("အရန်ဖိုင်တွင် စာရင်းပုံစံ မမှန်ကန်ပါ။");
  }
  return {
    transactions: data.transactions.map(item => ({
      ...item,
      id: String(item.id || crypto.randomUUID()),
      date: String(item.date || ""),
      type: item.type,
      amount: Number(item.amount),
      category: String(item.category || ""),
      description: String(item.description || "")
    })),
    shareholders: data.shareholders.map(item => ({
      id: String(item.id || crypto.randomUUID()),
      name: String(item.name || ""),
      shares: Number(item.shares),
      photo: String(item.photo || "")
    })),
    assets: (data.assets || []).map(item => ({
      id: String(item.id || crypto.randomUUID()),
      vehicleNo: String(item.vehicleNo || ""),
      name: String(item.name || ""),
      value: Number(item.value),
      purchaseDate: String(item.purchaseDate || ""),
      note: String(item.note || ""),
      photo: String(item.photo || "")
    })),
    userPhotos: data.userPhotos && typeof data.userPhotos === "object" ? data.userPhotos : {}
  };
}

function safeNormalizeWorkspaceData(data) {
  if (typeof normalizeWorkspaceData === "function") return normalizeWorkspaceData(data);
  return {
    transactions: [],
    shareholders: [],
    assets: [],
    userPhotos: {}
  };
}

async function readLegacyBackupFile() {
  const file = document.getElementById("legacyBackupFile").files[0];
  if (!file) return null;
  try {
    return safeNormalizeWorkspaceData(JSON.parse(await file.text()));
  } catch (error) {
    throw new Error(error instanceof SyntaxError ? "JSON အရန်ဖိုင်ကို ဖတ်မရပါ။" : error.message);
  }
}

async function openOnlineSession(session) {
  const remember = arguments[1] !== false;
  saveCloudToken(session.token, remember);
  saveCloudRefreshToken(session.refreshToken, remember);
  localStorage.setItem(CLOUD_PROFILE_KEY, JSON.stringify({ role: session.role, username: session.username }));
  currentRole = session.role;
  unlockApp(session.username, session.role);

  const loadWorkspace = async () => {
  try {
    const data = await apiRequest("data");
    transactions = data.transactions;
    shareholders = data.shareholders;
    assets = data.assets || [];

    if (currentRole === "admin" && !(transactions.length || shareholders.length || assets.length)) {
      let migration = pendingLegacyImport;
      if (!migration && legacyLocalData.hasSavedData) {
        migration = safeNormalizeWorkspaceData(legacyLocalData);
      }
      if (migration && (migration.transactions.length || migration.shareholders.length || migration.assets.length)) {
        const saved = await apiRequest("data", {
          method: "PUT",
          body: migration
        });
        transactions = migration.transactions;
        shareholders = migration.shareholders;
        assets = migration.assets;
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(SHAREHOLDERS_STORAGE_KEY);
        localStorage.removeItem(ASSETS_STORAGE_KEY);
        pendingLegacyImport = null;
        setSyncStatus("လက်ရှိစက်၏ စာရင်းများကို cloud သို့ တင်ပြီးပါပြီ။");
      }
    } else if (currentRole === "admin" && legacyLocalData.hasSavedData) {
      setSyncStatus("အွန်လိုင်းစာရင်းရှိပြီးသားဖြစ်သောကြောင့် စက်တွင်းစာရင်းကို အလိုအလျောက် မပေါင်းထားပါ။ JSON အရန်ဖိုင်ဖြင့် စစ်ဆေးပါ။", true);
    }

    if (isOnlineApp) {
      if (cloudRefreshTimer) window.clearInterval(cloudRefreshTimer);
      cloudRefreshTimer = window.setInterval(async () => {
        if (!getSavedCloudToken()) return;
        try {
          await refreshCloudData();
          if (!document.getElementById("syncStatus").classList.contains("error")) {
            setSyncStatus("အွန်လိုင်းစာရင်းနှင့် ချိတ်ဆက်ထားသည်။");
          }
        } catch {
          setSyncStatus("အွန်လိုင်းစာရင်း ချိတ်ဆက်မှု မအောင်မြင်ပါ။ အင်တာနက်ကို စစ်ဆေးပါ။", true);
        }
      }, 30000);
    }
    document.getElementById("loginPassword").value = "";
    document.getElementById("setupPassword").value = "";
    document.getElementById("setupPasswordConfirm").value = "";
    renderAll();
    return true;
  } catch (error) {
    setSyncStatus(error.message, true);
    return false;
  }
  };

  loadWorkspace();
  return true;
}

async function initializeOnlineAuth() {
  document.querySelector(".app-shell").classList.add("hidden");
  document.getElementById("authScreen").classList.remove("hidden");
  document.getElementById("authSubtitle").textContent = "Cloud အကောင့်ဖြင့် ဝင်ရောက်ပါ";
  try {
    let savedToken = getSavedCloudToken();
    if (savedToken) {
      const expiry = getJwtExpiry(savedToken);
      if (expiry && expiry <= Date.now()) {
        try {
          savedToken = (await refreshCloudSession()).token;
        } catch {
          clearSavedCloudToken();
          document.getElementById("loginForm").classList.remove("hidden");
          return;
        }
      }
      let cachedProfile = null;
      try {
        cachedProfile = JSON.parse(localStorage.getItem(CLOUD_PROFILE_KEY) || "null");
      } catch {
        localStorage.removeItem(CLOUD_PROFILE_KEY);
      }
      if (cachedProfile?.role && cachedProfile?.username) {
        const remember = Boolean(localStorage.getItem(CLOUD_SESSION_KEY));
        await openOnlineSession({ ...cachedProfile, token: savedToken }, remember);
        apiRequest("auth/me", { token: savedToken }).then(currentUser => {
          localStorage.setItem(CLOUD_PROFILE_KEY, JSON.stringify({ role: currentUser.role, username: currentUser.username }));
          currentRole = currentUser.role;
          currentUsername = currentUser.username;
          applyRoleVisibility();
          document.querySelectorAll(".sidebar-footer strong").forEach(element => element.textContent = currentUser.username);
          document.querySelector(".user-avatar").textContent = currentUser.username.slice(0, 1).toUpperCase();
        }).catch(error => {
          if (error.status === 401 || error.status === 403) {
            clearSavedCloudToken();
            showLoginScreen();
          }
        });
        return;
      }
      try {
        const currentUser = await apiRequest("auth/me", { token: savedToken });
        if (await openOnlineSession({ ...currentUser, token: savedToken }, Boolean(localStorage.getItem(CLOUD_SESSION_KEY)))) return;
      } catch {
        clearSavedCloudToken();
      }
    }
    document.getElementById("loginForm").classList.remove("hidden");
  } catch (error) {
    document.getElementById("authSubtitle").textContent = "Cloud ဝန်ဆောင်မှုကို ချိတ်ဆက်၍မရပါ။";
    showAuthError("loginError", error.message);
    document.getElementById("loginForm").classList.remove("hidden");
  }
}

document.getElementById("setupForm").addEventListener("submit", async event => {
  event.preventDefault();
  hideAuthError("setupError");
  const username = document.getElementById("setupUsername").value.trim();
  const password = document.getElementById("setupPassword").value;
  const confirmation = document.getElementById("setupPasswordConfirm").value;

  if (username.length < 3) {
    showAuthError("setupError", "Admin အမည်သည် အနည်းဆုံး ၃ လုံးရှိရမည်။");
    return;
  }
  if (password.length < 8) {
    showAuthError("setupError", "Password အနည်းဆုံး ၈ လုံးရှိရမည်။");
    return;
  }
  if (password !== confirmation) {
    showAuthError("setupError", "Password နှစ်ခု မတူညီပါ။");
    return;
  }

  const submitButton = event.submitter;
  submitButton.disabled = true;
  try {
    if (isOnlineApp) {
      pendingLegacyImport = await readLegacyBackupFile();
      const session = await apiRequest("auth/bootstrap", {
        method: "POST",
        body: { username, password }
      });
      if (!(await openOnlineSession(session))) {
        document.getElementById("setupForm").classList.add("hidden");
        document.getElementById("loginForm").classList.remove("hidden");
        document.getElementById("authSubtitle").textContent = "Admin ဖန်တီးပြီးပါပြီ။ အကောင့်ဖြင့် ဝင်ပါ။";
      }
      return;
    }
    const saltBytes = crypto.getRandomValues(new Uint8Array(16));
    const salt = bytesToHex(saltBytes);
    const hash = await derivePasswordHash(password, salt);
    localStorage.setItem(ACCOUNT_STORAGE_KEY, JSON.stringify({ username, salt, hash }));
    unlockApp(username);
  } catch (error) {
    showAuthError("setupError", error.message || "အကောင့်ဖန်တီး၍ မရသေးပါ။ ပြန်လည်ကြိုးစားပါ။");
  } finally {
    submitButton.disabled = false;
  }
});

document.getElementById("loginForm").onsubmit = async event => {
  event.preventDefault();
  hideAuthError("loginError");
  const username = document.getElementById("loginUsername").value.trim();
  const password = document.getElementById("loginPassword").value;
  const submitButton = event.submitter;
  const originalText = submitButton?.textContent;
  if (submitButton) {
    submitButton.disabled = true;
    submitButton.textContent = "Signing in...";
  }

  try {
    if (isOnlineApp) {
      const session = await apiRequest("auth/login", {
        method: "POST",
        body: { username, password }
      });
      await openOnlineSession(session, document.getElementById("rememberMe").checked);
      return;
    }
    const account = JSON.parse(localStorage.getItem(ACCOUNT_STORAGE_KEY) || "null");
    if (!account) return;
    const suppliedHash = await derivePasswordHash(password, account.salt);
    if (username === account.username && suppliedHash === account.hash) {
      unlockApp(account.username);
    } else {
      showAuthError("loginError", "အမည် သို့မဟုတ် Password မ đúngပါ။");
    }
  } catch (error) {
    showAuthError("loginError", error.message || "ဝင်ရောက်၍ မရသေးပါ။ ပြန်လည်ကြိုးစားပါ။");
  } finally {
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = originalText;
    }
  }
};

document.getElementById("newUserPhoto").addEventListener("change", async event => {
  try {
    selectedUserPhoto = await readImageFile(event.target.files[0], 500);
    document.getElementById("newUserPhotoPreview").innerHTML = selectedUserPhoto
      ? `<img src="${escapeHtml(selectedUserPhoto)}" alt="User photo">`
      : "Photo preview";
  } catch (error) {
    event.target.value = "";
    alert(error.message);
  }
});

document.getElementById("createUserForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  hideAuthError("createUserError");
  document.getElementById("createUserSuccess").classList.add("hidden");
  const username = document.getElementById("newUsername").value.trim();
  const password = document.getElementById("newUserPassword").value;
  const confirmation = document.getElementById("newUserPasswordConfirm").value;
  if (password !== confirmation) {
    showAuthError("createUserError", "Password နှစ်ခု မတူညီပါ။");
    return;
  }
  const button = document.getElementById("createUserButton");
  button.disabled = true;
  try {
    await apiRequest("users", { method: "POST", body: { username, password } });
    if (selectedUserPhoto) {
      const photos = loadUserPhotos();
      photos[username] = selectedUserPhoto;
      saveUserPhotos(photos);
    }
    form.reset();
    selectedUserPhoto = "";
    document.getElementById("newUserPhotoPreview").innerHTML = "Photo preview";
    const success = document.getElementById("createUserSuccess");
    success.textContent = "ကြည့်ရှုရန်သာ အကောင့် ဖန်တီးပြီးပါပြီ။";
    success.classList.remove("hidden");
    await renderUsers();
  } catch (error) {
    showAuthError("createUserError", error.message);
  } finally {
    button.disabled = false;
  }
});

document.getElementById("userRows").addEventListener("click", async event => {
  const button = event.target.closest("[data-user-delete]");
  if (!button || currentRole !== "admin") return;
  const username = button.dataset.userDelete;
  if (!confirm(`"${username}" အကောင့်ကို ဖျက်မလား။`)) return;
  try {
    await apiRequest(`users/${encodeURIComponent(username)}`, { method: "DELETE" });
    await renderUsers();
  } catch (error) {
    alert(error.message);
  }
});

document.getElementById("logoutBtn").addEventListener("click", async () => {
  if (isOnlineApp) {
    try {
      await apiRequest("auth/logout", { method: "POST" });
    } catch (error) {
      console.error("Cloud logout failed.", error);
      alert("ဒီစက်မှ ထွက်ပြီးပါပြီ။ Cloud session ကို ချက်ချင်းပိတ်၍မရသောကြောင့် ၁၂ နာရီအတွင်း အလိုအလျောက်သက်တမ်းကုန်ပါမည်။");
    }
    clearSavedCloudToken();
    if (cloudRefreshTimer) window.clearInterval(cloudRefreshTimer);
    cloudRefreshTimer = null;
  }
  localStorage.removeItem(SESSION_STORAGE_KEY);
  showLoginScreen();
});

setTheme(localStorage.getItem(THEME_STORAGE_KEY) === "dark"
  ? "dark"
  : localStorage.getItem(THEME_STORAGE_KEY) === "light"
    ? "light"
    : "dark");
populateShareOptions();
updateOwnershipValuePreview();
document.getElementById("today").textContent = new Date().toLocaleDateString("my-MM");
scheduleMonthlyRefresh();
updateConnectionStatus();
window.addEventListener("online", () => {
  updateConnectionStatus();
  setSyncStatus("အင်တာနက် ပြန်လည်ချိတ်ဆက်ပြီးပါပြီ။");
  if (document.getElementById("usersView") && !document.getElementById("usersView").classList.contains("hidden")) renderUsers();
});
window.addEventListener("offline", () => {
  updateConnectionStatus();
  setSyncStatus("အော့ဖ်လိုင်းဖြစ်နေပါသည်။ ပြောင်းလဲမှုများကို အွန်လိုင်းစာရင်းသို့ ပို့၍မရနိုင်ပါ။", true);
});
if (isOnlineApp) initializeOnlineAuth();
else initializeAuth();
