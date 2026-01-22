/**
 * SBB Anzeigetafel - Hauptanwendung
 */

// DOM Elemente
const stationInput = document.getElementById('station-input');
const suggestionsContainer = document.getElementById('suggestions');
const stationTypeSelector = document.getElementById('station-type-selector');
const btnBusTram = document.getElementById('btn-bus-tram');
const btnTrain = document.getElementById('btn-train');
const searchContainer = document.getElementById('search-container');
const displayContainer = document.getElementById('display-container');
const busTramDisplay = document.getElementById('bus-tram-display');
const trainDisplay = document.getElementById('train-display');
const backBtnBus = document.getElementById('back-btn-bus');
const backBtnTrain = document.getElementById('back-btn-train');

// State
let selectedStation = null;
let displayType = 'bus-tram'; // 'bus-tram' oder 'train'
let refreshInterval = null;
let timeInterval = null;
let searchTimeout = null;

// ==================== Initialisierung ====================

document.addEventListener('DOMContentLoaded', () => {
    initializeEventListeners();
    startClock();
});

function initializeEventListeners() {
    // Suchfeld
    stationInput.addEventListener('input', handleSearchInput);
    stationInput.addEventListener('focus', () => {
        if (stationInput.value.length >= 2) {
            handleSearchInput();
        }
    });
    
    // Klick ausserhalb schliesst Vorschläge
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.search-box')) {
            suggestionsContainer.innerHTML = '';
        }
    });
    
    // Typ-Auswahl
    btnBusTram.addEventListener('click', () => selectDisplayType('bus-tram'));
    btnTrain.addEventListener('click', () => selectDisplayType('train'));
    
    // Zurück-Buttons
    backBtnBus.addEventListener('click', goBack);
    backBtnTrain.addEventListener('click', goBack);
    
    // Keyboard Navigation
    stationInput.addEventListener('keydown', handleKeyboardNavigation);
}

// ==================== Suche ====================

function handleSearchInput() {
    const query = stationInput.value.trim();
    
    // Debounce
    clearTimeout(searchTimeout);
    
    if (query.length < 2) {
        suggestionsContainer.innerHTML = '';
        stationTypeSelector.classList.add('hidden');
        return;
    }
    
    searchTimeout = setTimeout(async () => {
        const stations = await searchStations(query);
        displaySuggestions(stations);
    }, 300);
}

function displaySuggestions(stations) {
    if (stations.length === 0) {
        suggestionsContainer.innerHTML = '<div class="suggestion-item">Keine Haltestellen gefunden</div>';
        return;
    }
    
    suggestionsContainer.innerHTML = stations.map((station, index) => {
        const icon = getStationIcon(station.type);
        const typeLabel = getStationTypeLabel(station.type);
        
        return `
            <div class="suggestion-item" data-index="${index}" data-id="${station.id}" data-name="${station.name}" data-type="${station.type}">
                <span class="suggestion-icon">${icon}</span>
                <span class="suggestion-name">${station.name}</span>
                <span class="suggestion-type">${typeLabel}</span>
            </div>
        `;
    }).join('');
    
    // Event Listener für Vorschläge
    document.querySelectorAll('.suggestion-item').forEach(item => {
        item.addEventListener('click', () => selectStation(item.dataset));
    });
}

function getStationIcon(type) {
    switch (type) {
        case 'train': return '🚆';
        case 'mixed': return '🚉';
        case 'tram': return '🚊';
        default: return '🚌';
    }
}

function getStationTypeLabel(type) {
    switch (type) {
        case 'train': return 'Bahnhof';
        case 'mixed': return 'Bahnhof';
        case 'tram': return 'Tram';
        default: return 'Haltestelle';
    }
}

// ==================== Haltestellenauswahl ====================

function selectStation(stationData) {
    selectedStation = {
        id: stationData.id,
        name: stationData.name,
        type: stationData.type
    };
    
    stationInput.value = stationData.name;
    suggestionsContainer.innerHTML = '';
    
    // Immer beide Optionen anzeigen - lässt User entscheiden
    stationTypeSelector.classList.remove('hidden');
    
    // Bei Bahnhöfen standardmässig Zug, sonst Bus/Tram
    if (stationData.type === 'mixed' || stationData.type === 'train') {
        selectDisplayType('train');
    } else {
        selectDisplayType('bus-tram');
    }
}

function selectDisplayType(type) {
    displayType = type;
    
    // Button-Status aktualisieren
    btnBusTram.classList.toggle('active', type === 'bus-tram');
    btnTrain.classList.toggle('active', type === 'train');
    
    // Anzeige öffnen wenn Station ausgewählt
    if (selectedStation) {
        showDisplay(type);
    }
}

// ==================== Anzeige ====================

function showDisplay(type) {
    // Suchbereich ausblenden
    searchContainer.classList.add('hidden');
    displayContainer.classList.remove('hidden');
    
    // Richtige Anzeige einblenden
    if (type === 'train') {
        busTramDisplay.classList.add('hidden');
        trainDisplay.classList.remove('hidden');
        document.getElementById('train-station-name').textContent = selectedStation.name;
        loadTrainDepartures();
    } else {
        trainDisplay.classList.add('hidden');
        busTramDisplay.classList.remove('hidden');
        document.getElementById('bus-station-name').textContent = selectedStation.name;
        loadBusTramDepartures();
    }
    
    // Auto-Refresh starten (alle 30 Sekunden)
    startAutoRefresh();
}

function goBack() {
    // Anzeigen ausblenden
    displayContainer.classList.add('hidden');
    busTramDisplay.classList.add('hidden');
    trainDisplay.classList.add('hidden');
    
    // Suchbereich einblenden
    searchContainer.classList.remove('hidden');
    
    // Refresh stoppen
    stopAutoRefresh();
}

// ==================== Bus/Tram Abfahrten ====================

async function loadBusTramDepartures() {
    const departuresContainer = document.getElementById('bus-departures');
    departuresContainer.innerHTML = '<div class="loading"></div>';
    try {
        // Erst mit Name, dann mit ID, dann zusammenführen
        let departuresByName = await getDepartures(selectedStation.name, null, 50);
        let departuresById = [];
        if (selectedStation.id && selectedStation.id !== selectedStation.name) {
            departuresById = await getDepartures(selectedStation.id, null, 50);
        }
        // Zusammenführen ohne Duplikate (nach Zeit, Linie, Ziel)
        const allDepartures = [...departuresByName, ...departuresById].filter((dep, idx, arr) =>
            arr.findIndex(d => d.scheduledTime?.getTime() === dep.scheduledTime?.getTime() && d.number === dep.number && d.to === dep.to) === idx
        );
        // Filtere Züge heraus (nur Bus, Tram, etc.)
        const departures = allDepartures.filter(dep => !isTrain(dep.categoryCode));
        if (departures.length === 0) {
            let errorMsg = '<div class="no-departures">Keine Bus/Tram Abfahrten gefunden.' +
                '<br><br><button class="back-btn" onclick="window.location.reload()">Neu laden</button>' +
                '<div style="margin-top:18px;font-size:0.95em;color:#ffb300;">Tipp: Prüfe Schreibweise oder versuche einen anderen Bahnhof/Haltestelle.<br>Manchmal liefert die SBB-API keine Daten.</div></div>';
            departuresContainer.innerHTML = errorMsg;
            return;
        }
        departuresContainer.innerHTML = departures.slice(0, 10).map(dep => {
            const minutes = getMinutesUntilDeparture(dep.actualTime);
            const lineLabel = dep.number || dep.category || '?';
            const isTram = dep.categoryCode === 'TRAM';
            // Icon: Tram oder Bus
            const iconSvg = isTram 
                ? `<svg class="departure-icon" viewBox="0 0 24 24"><path d="M19 16.94V8.5c0-2.79-2.61-3.4-6.01-3.49l.76-1.51H17V2H7v1.5h4.75l-.76 1.52C7.86 5.11 5 5.73 5 8.5v8.44c0 1.45 1.19 2.66 2.59 2.97L6 21.5v.5h2.23l2-2h3.54l2 2H18v-.5l-1.59-1.59c1.4-.31 2.59-1.52 2.59-2.97zM8 17c-.83 0-1.5-.67-1.5-1.5S7.17 14 8 14s1.5.67 1.5 1.5S8.83 17 8 17zm3-5.5H6V8h5v3.5zm2 0V8h5v3.5h-5zm3 5.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z" fill="#ffcc00"/></svg>`
                : `<svg class="departure-icon" viewBox="0 0 24 24"><path d="M4 16c0 .88.39 1.67 1 2.22V20c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h8v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1.78c.61-.55 1-1.34 1-2.22V6c0-3.5-3.58-4-8-4s-8 .5-8 4v10zm3.5 1c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14s1.5.67 1.5 1.5S8.33 17 7.5 17zm9 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm1.5-6H6V6h12v5z" fill="#ffcc00"/></svg>`;
            // Minuten-Anzeige
            let minutesDisplay = '';
            if (dep.isCancelled) {
                minutesDisplay = '';
            } else if (minutes <= 0) {
                minutesDisplay = '';
            } else {
                minutesDisplay = `${minutes}'`;
            }
            return `
                <div class="departure-row ${dep.isCancelled ? 'cancelled' : ''}">
                    <div class="departure-line">
                        <span class="line-badge">${lineLabel}</span>
                    </div>
                    <div class="departure-destination">${dep.to}</div>
                    <div class="departure-info">
                        ${iconSvg}
                        <span class="departure-minutes">${minutesDisplay}</span>
                    </div>
                </div>
            `;
        }).join('');
    } catch (error) {
        console.error('Fehler beim Laden der Abfahrten:', error);
        departuresContainer.innerHTML = '<div class="no-departures">Fehler beim Laden der Daten<br><br><button class="back-btn" onclick="window.location.reload()">Neu laden</button></div>';
    }
}

function getLineClass(categoryCode) {
    return 'line-default';
}

// ==================== Zug Abfahrten ====================

async function loadTrainDepartures() {
    const departuresContainer = document.getElementById('train-departures');
    departuresContainer.innerHTML = '<div class="loading"></div>';
    try {
        // Erst mit Name, dann mit ID, dann zusammenführen
        let departuresByName = await getDepartures(selectedStation.name, null, 50);
        let departuresById = [];
        if (selectedStation.id && selectedStation.id !== selectedStation.name) {
            departuresById = await getDepartures(selectedStation.id, null, 50);
        }
        // Zusammenführen ohne Duplikate (nach Zeit, Linie, Ziel)
        const allDepartures = [...departuresByName, ...departuresById].filter((dep, idx, arr) =>
            arr.findIndex(d => d.scheduledTime?.getTime() === dep.scheduledTime?.getTime() && d.number === dep.number && d.to === dep.to) === idx
        );
        // Nur Züge anzeigen - auch direkte Kategorie-Prüfung
        const departures = allDepartures.filter(dep => {
            const cat = (dep.category || '').toUpperCase();
            const code = (dep.categoryCode || '').toUpperCase();
            const isTrainDirect = ['S', 'IC', 'ICE', 'IR', 'IRE', 'RE', 'RB', 'EC', 'TGV', 'RJ', 'NJ', 'EN', 'R', 'EXT', 'PE', 'D', 'VAE'].includes(cat) ||
                                  /^S\d+$/.test(cat) ||  // S1, S2, S3, etc.
                                  /^IR\d*$/.test(cat) || // IR, IR15, etc.
                                  /^RE\d*$/.test(cat);   // RE, RE1, etc.
            return isTrain(code) || isTrainDirect;
        });
        if (departures.length === 0) {
            let errorMsg = '<div class="no-trains">Keine Zugverbindungen gefunden.' +
                '<br><br><button class="back-btn" onclick="window.location.reload()">Neu laden</button>' +
                '<div style="margin-top:18px;font-size:0.95em;color:#ffb300;">Tipp: Prüfe Schreibweise oder versuche einen anderen Bahnhof.<br>Manchmal liefert die SBB-API keine Daten.</div></div>';
            departuresContainer.innerHTML = errorMsg;
            return;
        }
        departuresContainer.innerHTML = departures.slice(0, 12).map(dep => {
            const timeStr = formatTime(dep.scheduledTime);
            const trainClass = getTrainClass(dep.categoryCode);
            const trainLabel = `${dep.category}${dep.number ? ' ' + dep.number : ''}`.trim();
            // Via-Stationen
            let viaText = '';
            if (dep.passList && dep.passList.length > 1) {
                const viaStations = dep.passList
                    .slice(1, 5)
                    .filter(s => s.station?.name && s.station.name !== dep.to)
                    .map(s => s.station.name);
                if (viaStations.length > 0) {
                    viaText = viaStations.join('  ');
                }
            }
            // Info-Bereich
            let infoHtml = '';
            if (dep.isCancelled) {
                infoHtml = '<span class="train-cancelled">Ausfall</span>';
            } else if (dep.delay > 0) {
                infoHtml = '';
            }
            // Gleis mit Sektor
            let platformHtml = '';
            if (dep.platform) {
                platformHtml = `<span class="train-platform">${dep.platform}</span>`;
            } else {
                platformHtml = '<span class="train-platform"></span>';
            }
            // Destination mit Via
            let destinationHtml = `<div class="train-destination">${dep.to}</div>`;
            if (viaText) {
                destinationHtml += `<div class="train-via">${viaText}</div>`;
            }
            return `
                <div class="train-row ${dep.isCancelled ? 'cancelled' : ''}">
                    <div class="col-time">
                        <span class="train-time">${timeStr}</span>
                    </div>
                    <div class="col-train">
                        <span class="train-type-badge ${trainClass}">${trainLabel}</span>
                    </div>
                    <div class="col-destination">
                        ${destinationHtml}
                    </div>
                    <div class="col-platform">
                        ${platformHtml}
                    </div>
                    <div class="col-info">
                        <div class="train-info">${infoHtml}</div>
                    </div>
                </div>
            `;
        }).join('');
    } catch (error) {
        console.error('Fehler beim Laden der Zugverbindungen:', error);
        departuresContainer.innerHTML = '<div class="no-trains">Fehler beim Laden der Daten<br><br><button class="back-btn" onclick="window.location.reload()">Neu laden</button></div>';
    }
}

function getTrainClass(categoryCode) {
    const code = (categoryCode || '').toUpperCase();
    
    // S-Bahn erkennen (S, S1, S2, S12, etc.)
    if (code === 'S' || /^S\d+$/.test(code)) return 'train-s';
    
    switch (code) {
        case 'IC': return 'train-ic';
        case 'ICE': return 'train-ice';
        case 'IR': 
        case 'IRE': return 'train-ir';
        case 'RE': 
        case 'RB':
        case 'R': return 'train-re';
        case 'TGV': return 'train-tgv';
        case 'EC': return 'train-ec';
        case 'RJ': 
        case 'RJX': return 'train-rj';
        default: 
            // IR mit Nummer (IR15, IR36, etc.)
            if (code.startsWith('IR')) return 'train-ir';
            // RE mit Nummer
            if (code.startsWith('RE')) return 'train-re';
            return 'train-default';
    }
}

// ==================== Uhr und Auto-Refresh ====================

function startClock() {
    updateClock();
    timeInterval = setInterval(updateClock, 1000);
}

function updateClock() {
    const now = new Date();
    const timeStr = formatTime(now, true);
    const timeStrShort = formatTime(now, false);
    
    // Bus/Tram Uhr
    const busTime = document.getElementById('bus-current-time');
    if (busTime) busTime.textContent = timeStrShort;
    
    // Zug Uhr
    const trainTime = document.getElementById('train-current-time');
    if (trainTime) trainTime.textContent = timeStr;
}

function startAutoRefresh() {
    stopAutoRefresh(); // Sicherstellen, dass kein alter Interval läuft
    
    refreshInterval = setInterval(() => {
        if (displayType === 'train') {
            loadTrainDepartures();
        } else {
            loadBusTramDepartures();
        }
    }, 30000); // Alle 30 Sekunden
}

function stopAutoRefresh() {
    if (refreshInterval) {
        clearInterval(refreshInterval);
        refreshInterval = null;
    }
}

// ==================== Keyboard Navigation ====================

function handleKeyboardNavigation(e) {
    const suggestions = document.querySelectorAll('.suggestion-item');
    if (suggestions.length === 0) return;
    
    const current = document.querySelector('.suggestion-item.selected');
    let index = current ? parseInt(current.dataset.index) : -1;
    
    switch (e.key) {
        case 'ArrowDown':
            e.preventDefault();
            index = Math.min(index + 1, suggestions.length - 1);
            break;
        case 'ArrowUp':
            e.preventDefault();
            index = Math.max(index - 1, 0);
            break;
        case 'Enter':
            e.preventDefault();
            if (current) {
                selectStation(current.dataset);
            } else if (suggestions.length > 0) {
                selectStation(suggestions[0].dataset);
            }
            return;
        case 'Escape':
            suggestionsContainer.innerHTML = '';
            return;
        default:
            return;
    }
    
    suggestions.forEach(s => s.classList.remove('selected'));
    if (suggestions[index]) {
        suggestions[index].classList.add('selected');
        suggestions[index].scrollIntoView({ block: 'nearest' });
    }
}
