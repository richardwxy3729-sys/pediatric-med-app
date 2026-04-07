/* ============================================================
   儿科用药查询系统 · 前端交互逻辑
   ============================================================ */

// ---- 症状快捷标签 ----
document.querySelectorAll('.symptom-tag').forEach(btn => {
  btn.addEventListener('click', () => {
    const ta = document.getElementById('symptoms');
    const symptom = btn.dataset.symptom;
    if (ta.value.includes(symptom)) {
      // 取消选中
      ta.value = ta.value.replace(new RegExp('[、,，]?' + symptom + '[、,，]?', 'g'), '').trim().replace(/^[、,，]+|[、,，]+$/g, '');
      btn.classList.remove('active');
    } else {
      ta.value = ta.value ? ta.value + '、' + symptom : symptom;
      btn.classList.add('active');
    }
  });
});

// ---- 年龄提示 ----
function updateAgeHint() {
  const val = parseFloat(document.getElementById('age_value').value);
  const unit = document.getElementById('age_unit').value;
  const hint = document.getElementById('age-hint');
  if (isNaN(val) || val < 0) { hint.textContent = ''; return; }
  if (unit === 'years') {
    hint.textContent = `≈ ${Math.round(val * 12)} 月龄`;
  } else {
    const y = Math.floor(val / 12);
    const m = Math.round(val % 12);
    hint.textContent = y > 0 ? `≈ ${y}岁${m > 0 ? m + '个月' : ''}` : '';
  }
}
document.getElementById('age_value').addEventListener('input', updateAgeHint);
document.getElementById('age_unit').addEventListener('change', updateAgeHint);

// ---- 状态管理 ----
function showState(state) {
  ['empty-state', 'loading-state', 'error-state', 'results-section'].forEach(id => {
    document.getElementById(id).classList.add('hidden');
  });
  document.getElementById(state).classList.remove('hidden');
}

// ---- 渲染单个药物卡片 ----
function renderMedCard(med, idx) {
  const d = med.dose_info || {};
  const restricted = d.age_restricted;

  let doseHtml = '';

  if (restricted) {
    const minMonths = d.min_age_months || 0;
    const minDisplay = minMonths >= 24
      ? `${Math.floor(minMonths / 12)}岁`
      : `${minMonths}月龄`;
    doseHtml = `
      <div class="age-warn">
        ⛔ 该药物不适用当前年龄（最低年龄要求：${minDisplay}），请勿使用！
      </div>`;
  } else if (d.fixed_doses && d.fixed_doses.length > 0) {
    // 固定剂量表格
    const rows = d.fixed_doses.map(([ageGroup, dosage]) => {
      // 判断是否是当前匹配项（由后端 frequency 字段）
      const isCurrent = d.frequency && d.frequency.includes(ageGroup);
      return `<tr class="${isCurrent ? 'current-age' : ''}">
        <td>${ageGroup}</td>
        <td>${dosage}</td>
      </tr>`;
    }).join('');

    const currentTip = d.frequency && d.frequency !== '请参照年龄剂量表'
      ? `<div class="dose-note">📍 当前患儿适用剂量：${d.frequency}</div>`
      : '';

    doseHtml = `
      <div class="dose-box">
        <div class="dose-box-header">💊 剂量参考（按年龄/体重）</div>
        <div class="dose-box-body">
          <table class="dose-table">
            <thead><tr><th>年龄 / 体重段</th><th>推荐剂量</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
          ${currentTip}
          ${d.route ? `<div class="dose-row"><span class="dose-label">给药途径</span><span class="dose-value">${d.route}</span></div>` : ''}
          ${d.course ? `<div class="dose-row"><span class="dose-label">疗程</span><span class="dose-value">${d.course}</span></div>` : ''}
          ${d.note ? `<div class="dose-note">ℹ️ ${d.note}</div>` : ''}
        </div>
      </div>`;
  } else if (d.single_dose_mg) {
    // 按体重计算
    const mlHtml = d.single_dose_ml
      ? `<div class="dose-row highlight">
          <span class="dose-label">液体剂量</span>
          <span class="dose-value large">${d.single_dose_ml} ml</span>
          <span class="dose-sub">${d.liquid_form?.label || ''}</span>
        </div>`
      : '';
    const otherForms = d.other_forms && d.other_forms.length > 0
      ? `<div class="dose-row"><span class="dose-label">其他剂型</span><span class="dose-value" style="font-size:14px">${d.other_forms.join('、')}</span></div>`
      : '';

    doseHtml = `
      <div class="dose-box">
        <div class="dose-box-header">⚖️ 按体重计算剂量</div>
        <div class="dose-box-body">
          <div class="dose-row highlight">
            <span class="dose-label">单次剂量</span>
            <span class="dose-value large">${d.single_dose_mg} mg</span>
          </div>
          ${mlHtml}
          ${d.daily_dose_mg ? `<div class="dose-row"><span class="dose-label">每日总量</span><span class="dose-value">${d.daily_dose_mg} mg</span></div>` : ''}
          ${d.frequency ? `<div class="dose-row"><span class="dose-label">用药频次</span><span class="dose-value" style="font-size:14px;color:var(--teal)">${d.frequency}</span></div>` : ''}
          ${d.route ? `<div class="dose-row"><span class="dose-label">给药途径</span><span class="dose-value" style="font-size:14px">${d.route}</span></div>` : ''}
          ${otherForms}
          ${d.age_note ? `<div class="dose-note">ℹ️ ${d.age_note}</div>` : ''}
        </div>
      </div>`;
  }

  // 注意事项
  const precautionItems = (med.precautions || []).map(p => `<li>${p}</li>`).join('');

  const cardId = `card-${idx}`;
  return `
    <div class="med-card ${restricted ? 'age-restricted' : ''}" id="${cardId}">
      <div class="med-card-top">
        <div class="med-name-block">
          <span class="med-name-cn">${med.name_cn}</span>
          <span class="med-name-en">${med.name_en}</span>
          <span class="med-brand">商品名：<span>${med.brand}</span></span>
        </div>
        <div class="med-tags">
          <span class="tag tag-category">${med.category}</span>
          <span class="tag tag-match">匹配词：${med.matched_keywords.slice(0, 3).join('、')}</span>
          ${restricted ? '<span class="tag tag-danger">年龄禁用</span>' : ''}
        </div>
      </div>
      <div class="med-summary">${med.summary}</div>

      ${doseHtml}

      <div class="precautions" style="margin-bottom:18px">
        <button class="precautions-toggle" onclick="togglePrecautions('prec-${idx}', this)">
          <span>⚠️ 用药注意事项（${med.precautions.length}条）</span>
          <span class="toggle-arrow" id="arrow-${idx}">▼</span>
        </button>
        <div class="precautions-body" id="prec-${idx}">
          <ul>${precautionItems}</ul>
        </div>
      </div>
    </div>`;
}

function togglePrecautions(bodyId, btn) {
  const body = document.getElementById(bodyId);
  const arrow = btn.querySelector('.toggle-arrow');
  body.classList.toggle('open');
  arrow.classList.toggle('open');
}

// ---- 表单提交 ----
document.getElementById('query-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  const symptoms  = document.getElementById('symptoms').value.trim();
  const ageValue  = document.getElementById('age_value').value;
  const ageUnit   = document.getElementById('age_unit').value;
  const weightKg  = document.getElementById('weight_kg').value;

  if (!symptoms || !ageValue || !weightKg) {
    showState('error-state');
    document.getElementById('error-message').textContent = '请填写所有必填项（症状、年龄、体重）';
    return;
  }

  const submitBtn = document.getElementById('submit-btn');
  submitBtn.disabled = true;
  showState('loading-state');

  try {
    const resp = await fetch('/api/recommend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        symptoms,
        age_value: parseFloat(ageValue),
        age_unit: ageUnit,
        weight_kg: parseFloat(weightKg),
      }),
    });

    const data = await resp.json();

    if (!resp.ok) {
      throw new Error(data.error || '服务器错误，请稍后重试');
    }

    renderResults(data);
  } catch (err) {
    showState('error-state');
    document.getElementById('error-message').textContent = err.message || '网络错误，请检查服务是否运行';
  } finally {
    submitBtn.disabled = false;
  }
});

function renderResults(data) {
  showState('results-section');

  const q = data.query;
  const ageDisplay = q.age_months >= 24
    ? `${(q.age_months / 12).toFixed(1)}岁`
    : `${q.age_months}月龄`;

  document.getElementById('query-info').textContent =
    `症状：${q.symptoms} · 年龄：${ageDisplay} · 体重：${q.weight_kg} kg`;

  const container = document.getElementById('results-container');
  container.innerHTML = '';

  if (!data.results || data.results.length === 0) {
    container.innerHTML = `
      <div class="no-results">
        <div class="icon">🔍</div>
        <p>未找到匹配的药物，请尝试使用不同的症状关键词（如：发热、咳嗽、腹泻、过敏等）</p>
      </div>`;
    return;
  }

  data.results.forEach((med, i) => {
    container.insertAdjacentHTML('beforeend', renderMedCard(med, i));
  });

  // 滚动到结果
  setTimeout(() => {
    document.getElementById('results-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 100);
}

// ---- 加载药物数据库 ----
async function loadDrugDatabase() {
  try {
    const resp = await fetch('/api/medications');
    const meds = await resp.json();
    const list = document.getElementById('drug-list');
    list.innerHTML = meds.map(m => `
      <div class="drug-item">
        <div class="drug-item-name">${m.name_cn}</div>
        <div class="drug-item-en">${m.name_en}</div>
        <span class="drug-item-cat">${m.category}</span>
        <div class="drug-item-summary">${m.summary}</div>
      </div>
    `).join('');
  } catch {
    document.getElementById('drug-list').innerHTML =
      '<p style="padding:16px;color:var(--gray-500)">药物列表加载失败</p>';
  }
}

loadDrugDatabase();
