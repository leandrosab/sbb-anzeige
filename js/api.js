/**
 * SBB API Module
 * Verwendet die öffentliche Transport API der Schweiz (transport.opendata.ch)
 */
//test
//test
const API_BASE = 'https://transport.opendata.ch/v1';

/**
 * Sucht nach Haltestellen/Bahnhöfen
 * @param {string} query - Suchbegriff
 * @returns {Promise<Array>} Liste der gefundenen Haltestellen
 */
async function searchStations(query) {
    if (!query || query.length < 2) return [];
    
    try {
        const response = await fetch(`${API_BASE}/locations?query=${encodeURIComponent(query)}&type=station`);
        if (!response.ok) throw new Error('API Fehler');
        const data = await response.json();
        
        if (!data.stations) return [];
        
        return data.stations.filter(station => station.id).map(station => ({
            id: station.id,
            name: station.name,
            coordinate: station.coordinate,
            // Alle Haltestellen als "mixed" behandeln - lässt User entscheiden
            type: determineStationType(station)
        }));
    } catch (error) {
        console.error('Fehler bei der Haltestellensuche:', error);
        return [];
    }
}

/**
 * Bestimmt den Typ der Haltestelle
 */
function determineStationType(station) {
    const name = (station.name || '').toLowerCase();
    
    // Keywords die auf Bahnhöfe hindeuten
    const trainKeywords = [' hb', 'hauptbahnhof', 'bahnhof', 'gare ', 'stazione', ' bhf', 'sbb ', 'cff ', 'ffs '];
    const isTrainStation = trainKeywords.some(kw => name.includes(kw));
    
    // Ausschluss: Reine Haltestellen (auch wenn sie "Bahnhof" im Namen haben wie "Bahnhofplatz")
    const busKeywords = ['platz', 'strasse', 'str.', 'weg', 'gasse', 'allee', 'brücke', 'post', 'kirche', 'schule', 'zentrum', 'park', 'dorf', 'markt'];
    const isBusStop = busKeywords.some(kw => name.includes(kw)) && !name.includes('bahnhof ') && !name.endsWith('bahnhof') && !name.includes(' hb');
    
    if (isBusStop) {
        return 'bus';
    }
    
    if (isTrainStation) {
        return 'mixed'; // Bahnhöfe haben meist beides
    }
    
    return 'bus'; // Standard: Bus/Tram
}

/**
 * Holt die Abfahrten für eine Haltestelle
 */
async function getDepartures(stationId, type = null, limit = 40) {
    try {
        // Basis URL mit Station
        let url = `${API_BASE}/stationboard?station=${encodeURIComponent(stationId)}&limit=${limit}`;
        
        const response = await fetch(url);
        if (!response.ok) throw new Error('API Fehler');
        const data = await response.json();
        
        if (!data.stationboard || data.stationboard.length === 0) {
            // Fallback: Versuche mit ID Parameter
            url = `${API_BASE}/stationboard?id=${encodeURIComponent(stationId)}&limit=${limit}`;
            const fallbackResponse = await fetch(url);
            if (!fallbackResponse.ok) return [];
            const fallbackData = await fallbackResponse.json();
            if (!fallbackData.stationboard) return [];
            return parseDepartures(fallbackData.stationboard, stationId);
        }
        
        return parseDepartures(data.stationboard, stationId);
    } catch (error) {
        console.error('Fehler beim Laden der Abfahrten:', error);
        return [];
    }
}

/**
 * Parsed die Abfahrtsdaten
 */
function parseDepartures(stationboard, stationId) {
    return stationboard.map(departure => {
        // Sichere Zeit-Extraktion
        let scheduledTime = null;
        let actualTime = null;
        let delayMinutes = 0;
        
        try {
            if (departure.stop?.departure) {
                scheduledTime = new Date(departure.stop.departure);
            }
            if (departure.stop?.prognosis?.departure) {
                actualTime = new Date(departure.stop.prognosis.departure);
            }
            
            if (scheduledTime && actualTime) {
                delayMinutes = Math.round((actualTime - scheduledTime) / 60000);
            }
            
            if (!actualTime) actualTime = scheduledTime;
        } catch (e) {
            console.warn('Zeit-Parse Fehler:', e);
        }
        
        // Kategorie bestimmen
        const category = (departure.category || '').toUpperCase();
        const number = departure.number || '';
        const categoryCode = getCategoryCode(category, number);
        
        return {
            id: departure.stop?.station?.id || stationId,
            name: departure.name || `${category} ${number}`,
            category: category,
            categoryCode: categoryCode,
            number: number,
            to: departure.to || 'Unbekannt',
            scheduledTime: scheduledTime,
            actualTime: actualTime,
            delay: delayMinutes,
            platform: departure.stop?.platform || departure.stop?.prognosis?.platform || null,
            platformChanged: departure.stop?.prognosis?.platform && 
                             departure.stop?.prognosis?.platform !== departure.stop?.platform,
            operator: departure.operator,
            passList: departure.passList || [],
            isCancelled: departure.stop?.prognosis?.departure === null && departure.stop?.departure !== null
        };
    }).filter(d => d.scheduledTime !== null); // Nur gültige Einträge
}

/**
 * Bestimmt den Kategorie-Code für die Anzeige
 */
function getCategoryCode(category, number) {
    const cat = (category || '').toUpperCase().trim();
    
    // S-Bahn Erkennung (z.B. "S", "S3", "S8", "S31")
    if (cat === 'S' || /^S\d+$/.test(cat)) return cat;
    
    // IR mit Nummer (IR 15, IR 36 etc.) - behalte vollständige Kategorie
    if (cat === 'IR' || /^IR\d*$/.test(cat)) return cat;
    
    // RE mit Nummer
    if (cat === 'RE' || /^RE\d*$/.test(cat)) return cat;
    
    // Züge - erweiterte Liste
    const trainCats = ['ICE', 'IC', 'EC', 'IRE', 'RB', 'SN', 'TGV', 'RJ', 'RJX', 'NJ', 'EN', 'CNL', 'R', 'EXT', 'PE', 'VAE', 'D', 'ARZ', 'ATZ'];
    if (trainCats.includes(cat)) return cat;
    
    // Bus Kategorien
    const busCats = ['B', 'BUS', 'NFB', 'KB', 'NFO', 'NB', 'TX'];
    if (busCats.includes(cat)) return 'BUS';
    
    // Tram Kategorien
    const tramCats = ['T', 'TRAM', 'NFT', 'STR', 'TN'];
    if (tramCats.includes(cat)) return 'TRAM';
    
    // Trolleybus
    if (['TB', 'TRO'].includes(cat)) return 'TROLLEY';
    
    // Metro
    if (['M', 'METRO', 'U'].includes(cat)) return 'METRO';
    
    // Schiff
    if (['BAT', 'FAE', 'SHIP', 'KAT', 'SCH'].includes(cat)) return 'SHIP';
    
    // Seilbahn / Standseilbahn
    if (['FUN', 'GB', 'LB', 'CC', 'PB', 'SL', 'ASC'].includes(cat)) return 'FUNICULAR';
    
    // Fallback: Wenn es eine Zahl ist, wahrscheinlich Bus/Tram
    if (!isNaN(number) && number !== '') return 'BUS';
    
    return cat || 'OTHER';
}

/**
 * Prüft ob es sich um einen Zug handelt
 */
function isTrain(categoryCode) {
    const code = (categoryCode || '').toUpperCase().trim();
    
    // S-Bahn (S, S1, S2, S31, etc.)
    if (code === 'S' || /^S\d+$/.test(code)) return true;
    
    // IR (IR, IR15, IR36, etc.)
    if (code === 'IR' || /^IR\d*$/.test(code)) return true;
    
    // RE (RE, RE1, RE2, etc.)
    if (code === 'RE' || /^RE\d*$/.test(code)) return true;
    
    // Andere Zugkategorien
    const trainCategories = ['ICE', 'IC', 'EC', 'IRE', 'RB', 'SN', 'TGV', 'RJ', 'RJX', 'NJ', 'EN', 'CNL', 'R', 'EXT', 'PE', 'D', 'VAE', 'ARZ', 'ATZ'];
    return trainCategories.includes(code);
}

/**
 * Prüft ob es sich um Bus/Tram handelt
 */
function isBusOrTram(categoryCode) {
    const code = (categoryCode || '').toUpperCase();
    const busTramCategories = ['BUS', 'TRAM', 'TROLLEY', 'METRO', 'SHIP', 'FUNICULAR', 'B', 'T', 'TB', 'M', 'OTHER'];
    return busTramCategories.includes(code) || !isTrain(code);
}

/**
 * Formatiert eine Zeit für die Anzeige
 */
function formatTime(date, withSeconds = false) {
    if (!date || !(date instanceof Date) || isNaN(date)) return '--:--';
    
    const hours = date.getHours().toString().padStart(2, '0');
    const minutes = date.getMinutes().toString().padStart(2, '0');
    
    if (withSeconds) {
        const seconds = date.getSeconds().toString().padStart(2, '0');
        return `${hours}:${minutes}:${seconds}`;
    }
    
    return `${hours}:${minutes}`;
}

/**
 * Formatiert ein Datum für die Anzeige
 */
function formatDate(date) {
    if (!date || !(date instanceof Date) || isNaN(date)) return '--.--.----';
    
    const day = date.getDate().toString().padStart(2, '0');
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const year = date.getFullYear();
    return `${day}.${month}.${year}`;
}

/**
 * Berechnet die Minuten bis zur Abfahrt
 */
function getMinutesUntilDeparture(departureTime) {
    if (!departureTime || !(departureTime instanceof Date)) return 999;
    const now = new Date();
    const diff = departureTime - now;
    return Math.floor(diff / 60000);
}
