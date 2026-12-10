// 請填入你部署後的 Google Apps Script 網頁應用程式網址
const GAS_API_URL = "https://script.google.com/macros/s/AKfycbwJn1jCGJkG1Yq9bwhkMeZlrdpodzMoCv1wXle8_3hprIbn2n5VZbeC6qfoNyre1pJrQA/exec";

let allPlants = [];
let allPhotos = [];
let plantMap = new Map();
let coverPhotoMap = new Map();
let imageUrlCache = new Map();

let viewMode = "TAXONOMY"; // TAXONOMY | TIMELINE
let filterMode = "ALL";    // ALL | ALIVE
let isAllExpanded = false;

const intersectionObserver = new IntersectionObserver((entries) =>
{
    entries.forEach((entry) =>
    {
        if(entry.isIntersecting)
        {
            const img = entry.target;
            const fileId = img.dataset.fileid;
            if(fileId && !img.dataset.loaded)
            {
                img.dataset.loaded = "1";
                loadPublicImage(img, fileId);
            }
        }
    });
}, { rootMargin: "250px" });

window.onload = async function()
{
    bindEvents();
    await fetchBackupData();
};

function bindEvents()
{
    document.getElementById("btnModeTaxonomy").onclick = () =>
    {
        if(viewMode === "TAXONOMY")
        {
            return;
        }
        viewMode = "TAXONOMY";
        isAllExpanded = false;
        updateModeButtons();
        renderCurrentView();
    };

    document.getElementById("btnModeTimeline").onclick = () =>
    {
        if(viewMode === "TIMELINE")
        {
            return;
        }
        viewMode = "TIMELINE";
        isAllExpanded = false;
        updateModeButtons();
        renderCurrentView();
    };

    document.getElementById("btnToggleAll").onclick = () =>
    {
        isAllExpanded = !isAllExpanded;
        document.getElementById("btnToggleAll").textContent = isAllExpanded ? "全部收合" : "全部展開";
        renderCurrentView();
    };

    document.getElementById("btnFilterAlive").onclick = () =>
    {
        filterMode = (filterMode === "ALL") ? "ALIVE" : "ALL";
        document.getElementById("btnFilterAlive").textContent = (filterMode === "ALL") ? "顯示：全部" : "顯示：僅存活";
        renderCurrentView();
    };

    document.getElementById("searchInput").addEventListener("input", () =>
    {
        renderCurrentView();
    });

    document.getElementById("detailModal").onclick = () =>
    {
        document.getElementById("detailModal").classList.remove("active");
    };
}

function updateModeButtons()
{
    document.getElementById("btnModeTaxonomy").classList.toggle("active", viewMode === "TAXONOMY");
    document.getElementById("btnModeTimeline").classList.toggle("active", viewMode === "TIMELINE");
    document.getElementById("btnToggleAll").textContent = "全部展開";
}

function parseTimestamp(raw)
{
    if(raw === null || raw === undefined || raw === "")
    {
        return null;
    }
    if(typeof raw === "number")
    {
        // 若為 10 位數秒級時間戳記，轉成毫秒
        return (raw < 10000000000) ? raw * 1000 : raw;
    }
    if(/^\d+$/.test(String(raw)))
    {
        const num = Number(raw);
        return (num < 10000000000) ? num * 1000 : num;
    }
    const parsed = Date.parse(String(raw));
    return isNaN(parsed) ? null : parsed;
}

async function fetchBackupData()
{
    const statusBar = document.getElementById("statusBar");
    try
    {
        const res = await fetch(`${GAS_API_URL}?action=data`);
        const data = await res.json();

        if(data.error)
        {
            statusBar.textContent = "載入失敗：" + data.error;
            return;
        }

        allPlants = data.plants || [];
        allPhotos = data.photos || [];

        plantMap.clear();
        allPlants.forEach((p) =>
        {
            plantMap.set(String(p.id), p);
        });

        coverPhotoMap.clear();
        allPhotos.forEach((ph) =>
        {
            const pid = String(ph.plantId);
            if(ph.fileId && (ph.isCover || !coverPhotoMap.has(pid)))
            {
                coverPhotoMap.set(pid, ph.fileId);
            }
        });

        statusBar.textContent = `最新備份：${data.backupName} ｜ 共 ${allPlants.length} 株植物、${allPhotos.length} 筆影像紀錄`;
        renderCurrentView();
    }
    catch(err)
    {
        console.error(err);
        statusBar.textContent = "無法連線至圖鑑伺服器，請稍後再試。";
    }
}

async function loadPublicImage(imgElement, fileId)
{
    if(imageUrlCache.has(fileId))
    {
        imgElement.src = imageUrlCache.get(fileId);
        return;
    }

    try
    {
        const res = await fetch(`${GAS_API_URL}?action=image&id=${encodeURIComponent(fileId)}`);
        const data = await res.json();
        if(data.url)
        {
            imageUrlCache.set(fileId, data.url);
            imgElement.src = data.url;
        }
    }
    catch(e)
    {
        console.warn("圖片載入失敗:", fileId);
    }
}

function renderCurrentView()
{
    const keyword = document.getElementById("searchInput").value.trim().toLowerCase();
    if(viewMode === "TAXONOMY")
    {
        renderTaxonomyView(keyword);
    }
    else
    {
        renderTimelineView(keyword);
    }
}

/* ==================== 模式一：科屬分類 ==================== */
function renderTaxonomyView(kw)
{
    const container = document.getElementById("albumContainer");
    container.innerHTML = "";

    const filtered = allPlants.filter((p) =>
    {
        if(filterMode === "ALIVE" && p.status !== "ALIVE")
        {
            return false;
        }
        if(kw)
        {
            const name = (p.name || "").toLowerCase();
            const family = (p.family || "").toLowerCase();
            const genus = (p.genus || "").toLowerCase();
            return name.includes(kw) || family.includes(kw) || genus.includes(kw);
        }
        return true;
    });

    if(filtered.length === 0)
    {
        container.innerHTML = `<div class="empty-hint">找不到符合條件的植物紀錄。</div>`;
        return;
    }

    const familyMap = new Map();
    filtered.forEach((p) =>
    {
        const familyName = (p.family && p.family.trim()) ? p.family.trim() : "未分類科";
        const genusName = (p.genus && p.genus.trim()) ? p.genus.trim() : "未分類屬";

        if(!familyMap.has(familyName))
        {
            familyMap.set(familyName, new Map());
        }
        const genusMap = familyMap.get(familyName);
        if(!genusMap.has(genusName))
        {
            genusMap.set(genusName, []);
        }
        genusMap.get(genusName).push(p);
    });

    const autoExpand = kw.length > 0 || isAllExpanded;

    familyMap.forEach((genusMap, familyName) =>
    {
        let familyTotal = 0;
        genusMap.forEach((list) =>
        {
            familyTotal += list.length;
        });

        const familyGroup = document.createElement("div");
        familyGroup.className = "family-group";

        const familyHeader = document.createElement("div");
        familyHeader.className = "family-header" + (autoExpand ? "" : " collapsed");
        familyHeader.textContent = `${familyName}(${familyTotal})`;

        const familyContent = document.createElement("div");
        familyContent.className = "family-content" + (autoExpand ? "" : " hidden");

        familyHeader.onclick = () =>
        {
            familyHeader.classList.toggle("collapsed");
            familyContent.classList.toggle("hidden");
        };

        genusMap.forEach((plants, genusName) =>
        {
            const genusGroup = document.createElement("div");
            genusGroup.className = "genus-group";

            const genusHeader = document.createElement("div");
            genusHeader.className = "genus-header" + (autoExpand ? "" : " collapsed");
            genusHeader.textContent = `${genusName}(${plants.length})`;

            const plantGrid = document.createElement("div");
            plantGrid.className = "plant-grid" + (autoExpand ? "" : " hidden");

            genusHeader.onclick = () =>
            {
                genusHeader.classList.toggle("collapsed");
                plantGrid.classList.toggle("hidden");
            };

            plants.forEach((plant) =>
            {
                const card = document.createElement("div");
                card.className = "plant-card";

                const coverFileId = coverPhotoMap.get(String(plant.id));
                if(coverFileId)
                {
                    const img = document.createElement("img");
                    img.alt = plant.name;
                    img.dataset.fileid = coverFileId;
                    intersectionObserver.observe(img);
                    card.appendChild(img);
                }
                else
                {
                    const ph = document.createElement("div");
                    ph.className = "placeholder";
                    ph.textContent = "無封面照片";
                    card.appendChild(ph);
                }

                const label = document.createElement("div");
                label.className = "card-label";

                if(plant.status === "DEAD")
                {
                    label.innerHTML += `<svg class="dead-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>`;
                }

                const nameSpan = document.createElement("span");
                nameSpan.className = "name-text";
                nameSpan.textContent = plant.name;
                label.appendChild(nameSpan);

                card.appendChild(label);
                card.onclick = () => openDetailModal(plant, coverFileId, null);
                plantGrid.appendChild(card);
            });

            genusGroup.appendChild(genusHeader);
            genusGroup.appendChild(plantGrid);
            familyContent.appendChild(genusGroup);
        });

        familyGroup.appendChild(familyHeader);
        familyGroup.appendChild(familyContent);
        container.appendChild(familyGroup);
    });
}

/* ==================== 模式二：生長日誌時間軸 ==================== */
function renderTimelineView(kw)
{
    const container = document.getElementById("albumContainer");
    container.innerHTML = "";

    const validRecords = [];
    allPhotos.forEach((ph) =>
    {
        if(!ph.fileId)
        {
            return;
        }
        const plant = plantMap.get(String(ph.plantId));
        if(!plant)
        {
            return;
        }
        if(filterMode === "ALIVE" && plant.status !== "ALIVE")
        {
            return;
        }
        if(kw)
        {
            const name = (plant.name || "").toLowerCase();
            const family = (plant.family || "").toLowerCase();
            const genus = (plant.genus || "").toLowerCase();
            const label = (ph.label || "").toLowerCase();
            if(!name.includes(kw) && !family.includes(kw) && !genus.includes(kw) && !label.includes(kw))
            {
                return;
            }
        }

        // 若照片沒有日期，退而使用該植株的入手日期或當前時間避免整筆被隱藏
        const ts = parseTimestamp(ph.date) || parseTimestamp(plant.acquireDate) || Date.now();
        validRecords.push({ photo: ph, plant: plant, timestamp: ts });
    });

    if(validRecords.length === 0)
    {
        container.innerHTML = `<div class="empty-hint">找不到符合條件的生長日誌影像。</div>`;
        return;
    }

    validRecords.sort((a, b) => b.timestamp - a.timestamp);

    const yearMap = new Map();
    validRecords.forEach((item) =>
    {
        const d = new Date(item.timestamp);
        const yearStr = `${d.getFullYear()}年`;
        const monthStr = `${d.getMonth() + 1}月`;
        const dayStr = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`;

        if(!yearMap.has(yearStr))
        {
            yearMap.set(yearStr, new Map());
        }
        const monthMap = yearMap.get(yearStr);
        if(!monthMap.has(monthStr))
        {
            monthMap.set(monthStr, new Map());
        }
        const dayMap = monthMap.get(monthStr);
        if(!dayMap.has(dayStr))
        {
            dayMap.set(dayStr, []);
        }
        dayMap.get(dayStr).push(item);
    });

    const wrapper = document.createElement("div");
    wrapper.className = "timeline-wrapper";

    let isFirstYear = true;
    let isFirstMonth = true;

    yearMap.forEach((monthMap, yearStr) =>
    {
        let yearCount = 0;
        monthMap.forEach((dayMap) =>
        {
            dayMap.forEach((list) =>
            {
                yearCount += list.length;
            });
        });

        const expandYear = kw.length > 0 || isAllExpanded || isFirstYear;
        isFirstYear = false;

        const yearGroup = document.createElement("div");
        yearGroup.className = "year-group";

        const yearHeader = document.createElement("div");
        yearHeader.className = "year-header" + (expandYear ? "" : " collapsed");
        yearHeader.textContent = `${yearStr}（${yearCount}筆）`;

        const yearContent = document.createElement("div");
        yearContent.className = "year-content" + (expandYear ? "" : " hidden");

        yearHeader.onclick = () =>
        {
            yearHeader.classList.toggle("collapsed");
            yearContent.classList.toggle("hidden");
        };

        monthMap.forEach((dayMap, monthStr) =>
        {
            let monthCount = 0;
            dayMap.forEach((list) =>
            {
                monthCount += list.length;
            });

            const expandMonth = kw.length > 0 || isAllExpanded || isFirstMonth;
            isFirstMonth = false;

            const monthGroup = document.createElement("div");
            monthGroup.className = "month-group";

            const monthHeader = document.createElement("div");
            monthHeader.className = "month-header" + (expandMonth ? "" : " collapsed");
            monthHeader.textContent = `${monthStr}（${monthCount}筆）`;

            const monthContent = document.createElement("div");
            monthContent.className = "month-content" + (expandMonth ? "" : " hidden");

            monthHeader.onclick = () =>
            {
                monthHeader.classList.toggle("collapsed");
                monthContent.classList.toggle("hidden");
            };

            dayMap.forEach((items, dayStr) =>
            {
                const dayBlock = document.createElement("div");
                dayBlock.className = "day-block";

                const dayHeader = document.createElement("div");
                dayHeader.className = "day-header";
                dayHeader.textContent = dayStr;

                const grid = document.createElement("div");
                grid.className = "timeline-grid";

                items.forEach(({ photo, plant }) =>
                {
                    const itemEl = document.createElement("div");
                    itemEl.className = "timeline-item";

                    const thumb = document.createElement("div");
                    thumb.className = "timeline-thumb";

                    const img = document.createElement("img");
                    img.alt = plant.name;
                    img.dataset.fileid = photo.fileId;
                    intersectionObserver.observe(img);
                    thumb.appendChild(img);

                    const caption = document.createElement("div");
                    caption.className = "timeline-caption";
                    caption.textContent = photo.label ? `${plant.name}：${photo.label}` : plant.name;

                    itemEl.appendChild(thumb);
                    itemEl.appendChild(caption);
                    itemEl.onclick = () => openDetailModal(plant, photo.fileId, dayStr);
                    grid.appendChild(itemEl);
                });

                dayBlock.appendChild(dayHeader);
                dayBlock.appendChild(grid);
                monthContent.appendChild(dayBlock);
            });

            monthGroup.appendChild(monthHeader);
            monthGroup.appendChild(monthContent);
            yearContent.appendChild(monthGroup);
        });

        yearGroup.appendChild(yearHeader);
        yearGroup.appendChild(yearContent);
        wrapper.appendChild(yearGroup);
    });

    container.appendChild(wrapper);
}

function openDetailModal(plant, fileId, photoDateStr)
{
    const modal = document.getElementById("detailModal");
    const imgWrap = document.getElementById("modalImgWrap");
    const title = document.getElementById("modalTitle");
    const meta = document.getElementById("modalMeta");

    imgWrap.innerHTML = "";
    if(fileId)
    {
        const img = document.createElement("img");
        if(imageUrlCache.has(fileId))
        {
            img.src = imageUrlCache.get(fileId);
        }
        else
        {
            loadPublicImage(img, fileId);
        }
        imgWrap.appendChild(img);
    }

    title.textContent = plant.name;
    const statusText = (plant.status === "ALIVE") ? "存活中" : "已死亡 / 紀錄封存";
    const acquireTs = parseTimestamp(plant.acquireDate);
    const acquireDate = acquireTs ? new Date(acquireTs).toLocaleDateString("zh-TW") : "無紀錄";
    const dateLine = photoDateStr ? `拍攝日期：${photoDateStr}<br>` : "";

    meta.innerHTML = `
        ${dateLine}
        科屬：${plant.family || "-"} / ${plant.genus || "-"}<br>
        狀態：${statusText}<br>
        入手日期：${acquireDate}
    `;

    modal.classList.add("active");
}
