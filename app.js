const GAS_API_URL = "https://script.google.com/macros/s/AKfycbwJn1jCGJkG1Yq9bwhkMeZlrdpodzMoCv1wXle8_3hprIbn2n5VZbeC6qfoNyre1pJrQA/exec";

let allPlants = [];
let allPhotos = [];
let plantMap = new Map();
let plantPhotosMap = new Map();
let coverPhotoMap = new Map();
let imageUrlCache = new Map();

let familyRankMap = new Map();
let genusRankMapByFamily = new Map();

let viewMode = "TAXONOMY"; // TAXONOMY | TIMELINE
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

    document.getElementById("searchInput").addEventListener("input", () =>
    {
        renderCurrentView();
    });

    document.getElementById("detailModal").onclick = () =>
    {
        document.getElementById("detailModal").classList.remove("active");
    };

    document.getElementById("btnCloseModal").onclick = () =>
    {
        document.getElementById("detailModal").classList.remove("active");
    };

    document.getElementById("photoLightbox").onclick = () =>
    {
        document.getElementById("photoLightbox").classList.remove("active");
    };
}

function updateModeButtons()
{
    document.getElementById("btnModeTaxonomy").classList.toggle("active", viewMode === "TAXONOMY");
    document.getElementById("btnModeTimeline").classList.toggle("active", viewMode === "TIMELINE");
    document.getElementById("btnToggleAll").textContent = "全部展開";
}

function buildClassificationOrder(classificationOrder)
{
    familyRankMap.clear();
    genusRankMapByFamily.clear();

    if(!classificationOrder)
    {
        return;
    }

    if(Array.isArray(classificationOrder.families))
    {
        classificationOrder.families.forEach((famName, idx) =>
        {
            familyRankMap.set(String(famName).trim(), idx);
        });
    }

    if(classificationOrder.genera && typeof classificationOrder.genera === "object")
    {
        Object.entries(classificationOrder.genera).forEach(([famName, genusArray]) =>
        {
            if(Array.isArray(genusArray))
            {
                const gMap = new Map();
                genusArray.forEach((gName, idx) =>
                {
                    gMap.set(String(gName).trim(), idx);
                });
                genusRankMapByFamily.set(String(famName).trim(), gMap);
            }
        });
    }
}

function sortFamilies(familyNames)
{
    return familyNames.sort((a, b) =>
    {
        const rankA = familyRankMap.has(a) ? familyRankMap.get(a) : Number.MAX_SAFE_INTEGER;
        const rankB = familyRankMap.has(b) ? familyRankMap.get(b) : Number.MAX_SAFE_INTEGER;
        if(rankA !== rankB)
        {
            return rankA - rankB;
        }
        return a.localeCompare(b, "zh-TW");
    });
}

function sortGenera(familyName, genusNames)
{
    const gMap = genusRankMapByFamily.get(familyName);
    return genusNames.sort((a, b) =>
    {
        const rankA = (gMap && gMap.has(a)) ? gMap.get(a) : Number.MAX_SAFE_INTEGER;
        const rankB = (gMap && gMap.has(b)) ? gMap.get(b) : Number.MAX_SAFE_INTEGER;
        if(rankA !== rankB)
        {
            return rankA - rankB;
        }
        return a.localeCompare(b, "zh-TW");
    });
}

function parseCustomDate(raw)
{
    if(raw === null || raw === undefined || raw === "")
    {
        return null;
    }
    if(typeof raw === "number")
    {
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

function formatDateYMD(ts)
{
    if(!ts)
    {
        return "未設定日期";
    }
    const d = new Date(ts);
    return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`;
}

function formatTaxonomyPath(plant)
{
    const fam = (plant.family && plant.family.trim()) ? plant.family.trim() : "未分類科";
    const gen = (plant.genus && plant.genus.trim()) ? plant.genus.trim() : "未分類屬";
    const spe = (plant.species && plant.species.trim()) ? plant.species.trim() : "未分類種";
    return `${fam} / ${gen} / ${spe}`;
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

        buildClassificationOrder(data.classificationOrder);

        plantMap.clear();
        allPlants.forEach((p) =>
        {
            plantMap.set(String(p.id), p);
        });

        plantPhotosMap.clear();
        coverPhotoMap.clear();

        allPhotos.forEach((ph) =>
        {
            if(!ph.fileId)
            {
                return;
            }
            const pid = String(ph.plantId);
            const rawDate = (ph.customDate !== undefined && ph.customDate !== null) ? ph.customDate : ph.date;
            const ts = parseCustomDate(rawDate) || 0;
            const photoItem = { ...ph, timestamp: ts };

            if(!plantPhotosMap.has(pid))
            {
                plantPhotosMap.set(pid, []);
            }
            plantPhotosMap.get(pid).push(photoItem);

            if(ph.isCover || !coverPhotoMap.has(pid))
            {
                coverPhotoMap.set(pid, ph.fileId);
            }
        });

        plantPhotosMap.forEach((list) =>
        {
            list.sort((a, b) => b.timestamp - a.timestamp);
        });

        const aliveCount = allPlants.filter(p => p.status === "ALIVE").length;
        const archivedCount = allPlants.length - aliveCount;
        statusBar.textContent = `最新備份：${data.backupName} ｜ 收藏 ${aliveCount} 株（已封存 ${archivedCount} 株）`;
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

function createPlantCardElement(plant)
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
    label.textContent = plant.name;
    card.appendChild(label);

    card.onclick = () => openPlantHistoryModal(plant);
    return card;
}

/* ==================== 模式一：科屬分類 + 底部已封存 ==================== */
function renderTaxonomyView(kw)
{
    const container = document.getElementById("albumContainer");
    container.innerHTML = "";

    const alivePlants = [];
    const archivedPlants = [];

    allPlants.forEach((p) =>
    {
        if(kw)
        {
            const name = (p.name || "").toLowerCase();
            const family = (p.family || "").toLowerCase();
            const genus = (p.genus || "").toLowerCase();
            const species = (p.species || "").toLowerCase();
            if(!name.includes(kw) && !family.includes(kw) && !genus.includes(kw) && !species.includes(kw))
            {
                return;
            }
        }

        if(p.status === "ALIVE")
        {
            alivePlants.push(p);
        }
        else
        {
            archivedPlants.push(p);
        }
    });

    if(alivePlants.length === 0 && archivedPlants.length === 0)
    {
        container.innerHTML = `<div class="empty-hint">找不到符合條件的植物紀錄。</div>`;
        return;
    }

    const autoExpand = kw.length > 0 || isAllExpanded;

    // 1. 上方存活植物：依 classificationOrder 排列科 -> 屬 -> 卡片
    const familyMap = new Map();
    alivePlants.forEach((p) =>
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

    const sortedFamilies = sortFamilies(Array.from(familyMap.keys()));

    sortedFamilies.forEach((familyName) =>
    {
        const genusMap = familyMap.get(familyName);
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

        const sortedGenera = sortGenera(familyName, Array.from(genusMap.keys()));

        sortedGenera.forEach((genusName) =>
        {
            const plants = genusMap.get(genusName);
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
                plantGrid.appendChild(createPlantCardElement(plant));
            });

            genusGroup.appendChild(genusHeader);
            genusGroup.appendChild(plantGrid);
            familyContent.appendChild(genusGroup);
        });

        familyGroup.appendChild(familyHeader);
        familyGroup.appendChild(familyContent);
        container.appendChild(familyGroup);
    });

    // 2. 最下方獨立灰色區塊「已封存」：只分科名、不分屬名
    if(archivedPlants.length > 0)
    {
        const archivedSection = document.createElement("div");
        archivedSection.className = "archived-section";

        const rootHeader = document.createElement("div");
        rootHeader.className = "archived-root-header" + (autoExpand ? "" : " collapsed");
        rootHeader.textContent = `已封存(${archivedPlants.length})`;

        const rootContent = document.createElement("div");
        rootContent.className = "family-content" + (autoExpand ? "" : " hidden");

        rootHeader.onclick = () =>
        {
            rootHeader.classList.toggle("collapsed");
            rootContent.classList.toggle("hidden");
        };

        const archivedFamilyMap = new Map();
        archivedPlants.forEach((p) =>
        {
            const familyName = (p.family && p.family.trim()) ? p.family.trim() : "未分類科";
            if(!archivedFamilyMap.has(familyName))
            {
                archivedFamilyMap.set(familyName, []);
            }
            archivedFamilyMap.get(familyName).push(p);
        });

        const sortedArchivedFamilies = sortFamilies(Array.from(archivedFamilyMap.keys()));

        sortedArchivedFamilies.forEach((familyName) =>
        {
            const plants = archivedFamilyMap.get(familyName);
            const famGroup = document.createElement("div");
            famGroup.className = "genus-group";

            const famHeader = document.createElement("div");
            famHeader.className = "archived-family-header" + (autoExpand ? "" : " collapsed");
            famHeader.textContent = `${familyName}(${plants.length})`;

            const plantGrid = document.createElement("div");
            plantGrid.className = "plant-grid" + (autoExpand ? "" : " hidden");

            famHeader.onclick = () =>
            {
                famHeader.classList.toggle("collapsed");
                plantGrid.classList.toggle("hidden");
            };

            plants.forEach((plant) =>
            {
                plantGrid.appendChild(createPlantCardElement(plant));
            });

            famGroup.appendChild(famHeader);
            famGroup.appendChild(plantGrid);
            rootContent.appendChild(famGroup);
        });

        archivedSection.appendChild(rootHeader);
        archivedSection.appendChild(rootContent);
        container.appendChild(archivedSection);
    }
}

/* ==================== 模式二：生長日誌時間軸（完全依據 customDate） ==================== */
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
        if(kw)
        {
            const name = (plant.name || "").toLowerCase();
            const family = (plant.family || "").toLowerCase();
            const genus = (plant.genus || "").toLowerCase();
            const species = (plant.species || "").toLowerCase();
            const label = (ph.label || "").toLowerCase();
            if(!name.includes(kw) && !family.includes(kw) && !genus.includes(kw) && !species.includes(kw) && !label.includes(kw))
            {
                return;
            }
        }

        const rawDate = (ph.customDate !== undefined && ph.customDate !== null) ? ph.customDate : ph.date;
        const ts = parseCustomDate(rawDate);
        if(!ts)
        {
            return;
        }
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
        const dayStr = formatDateYMD(item.timestamp);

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
                    itemEl.onclick = () => openPlantHistoryModal(plant);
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

/* ==================== 點擊卡片：並排顯示科/屬/種與所有照片紀錄 ==================== */
function openPlantHistoryModal(plant)
{
    const modal = document.getElementById("detailModal");
    const title = document.getElementById("modalTitle");
    const subtitle = document.getElementById("modalSubtitle");
    const listWrap = document.getElementById("modalHistoryList");

    title.textContent = plant.name;
    const records = plantPhotosMap.get(String(plant.id)) || [];
    subtitle.textContent = `${formatTaxonomyPath(plant)} ｜ 共 ${records.length} 筆影像紀錄`;

    listWrap.innerHTML = "";
    document.querySelector(".modal-body").scrollTop = 0;

    if(records.length === 0)
    {
        listWrap.innerHTML = `<div class="empty-hint">此植物目前尚無照片紀錄。</div>`;
        modal.classList.add("active");
        return;
    }

    records.forEach((rec) =>
    {
        const card = document.createElement("div");
        card.className = "history-record";

        const imgBox = document.createElement("div");
        imgBox.className = "history-record-img";

        const img = document.createElement("img");
        img.alt = plant.name;
        if(imageUrlCache.has(rec.fileId))
        {
            img.src = imageUrlCache.get(rec.fileId);
        }
        else
        {
            loadPublicImage(img, rec.fileId);
        }
        imgBox.appendChild(img);

        const footer = document.createElement("div");
        footer.className = "history-record-footer";

        const dateSpan = document.createElement("span");
        dateSpan.textContent = formatDateYMD(rec.timestamp);
        footer.appendChild(dateSpan);

        if(rec.label)
        {
            const tagSpan = document.createElement("span");
            tagSpan.className = "history-record-tag";
            tagSpan.textContent = rec.label;
            footer.appendChild(tagSpan);
        }

        card.appendChild(imgBox);
        card.appendChild(footer);

        card.onclick = () =>
        {
            if(img.src)
            {
                document.getElementById("lightboxImg").src = img.src;
                document.getElementById("photoLightbox").classList.add("active");
            }
        };

        listWrap.appendChild(card);
    });

    modal.classList.add("active");
}
