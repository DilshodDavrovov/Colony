'use strict';
// ═══════════════════════════════════════════════════════════════════════════════
// BALANCE — все цифры, стоимости, ставки и коэффициенты игры в одном файле.
// Редактируйте этот файл для настройки баланса.
// ═══════════════════════════════════════════════════════════════════════════════

// ── Население ───────────────────────────────────────────────────────────────
const WORKER_RATIO               = 0.40;   // доля жителей, которая является рабочими
const FOOD_CONSUMPTION_DIVISOR   = 15;     // 1 еды в ход на каждые N жителей
const POP_GROWTH_RATE            = 0.14;   // % свободного жилья заполняется в год
const FAMINE_LOSS_RATE           = 0.025;  // % населения гибнет за ход при голоде
const HOUSING_SHORTAGE_LOSS_RATE = 0.05;   // % избытка населения гибнет при нехватке жилья

// ── Экономика ────────────────────────────────────────────────────────────────
const SALARY_PER_WORKER        = 10;     // зарплата за одного занятого рабочего в ход
const YEARLY_MAINTENANCE_RATE  = 0.02;   // % стоимости здания платится ежегодно за обслуживание
const REPAIR_COST_PER_POINT    = 5;      // стоимость ремонта за 1 пункт прочности

// ── Начальные ресурсы ────────────────────────────────────────────────────────
const STARTING_RESOURCES = {
    money: 8000, energy: 0, population: 50,
    wood: 100, stone: 80, metal: 0, fuel: 20, food: 120
};

// ── Базовые лимиты хранения ──────────────────────────────────────────────────
const BASE_RESOURCE_LIMITS = {
    wood: 300, stone: 300, metal: 100, fuel: 80, food: 300
};

// ── Рынок: цены за единицу ───────────────────────────────────────────────────
// buy = цена покупки у рынка (вы платите), sell = цена продажи рынку (вы получаете)
const MARKET_PRICES = {
    wood:  { buy: 22, sell: 12 },
    stone: { buy: 18, sell: 10 },
    metal: { buy: 45, sell: 28 },
    fuel:  { buy: 50, sell: 32 },
    food:  { buy: 12, sell: 7  },
};

// ── Банк: кредиты и депозиты ─────────────────────────────────────────────────
// amount/minAmount — сумма в рублях, turns — срок в ходах, rate — процент (0.20 = 20%)
const BANK_LOANS = [
    { id: 'small',  name: 'Малый кредит',   amount:  3000, turns: 12, rate: 0.20 },
    { id: 'medium', name: 'Средний кредит',  amount:  8000, turns: 24, rate: 0.25 },
    { id: 'large',  name: 'Крупный кредит',  amount: 18000, turns: 36, rate: 0.30 },
];
const BANK_DEPOSITS = [
    { id: 'short',  name: 'Краткий депозит',  minAmount:   500, turns:  8, rate: 0.10 },
    { id: 'medium', name: 'Средний депозит',  minAmount:  2000, turns: 16, rate: 0.18 },
    { id: 'long',   name: 'Долгий депозит',   minAmount:  5000, turns: 30, rate: 0.28 },
];

// ── Здания ───────────────────────────────────────────────────────────────────
// cost         — стоимость строительства
// production   — производство ресурсов в ход
// consumption  — потребление ресурсов в ход (energy — постоянно, fuel — per turn)
// workers      — рабочих мест занимает
// populationCapacity — жильё (обеспечивает N жителей)
// maxDurability / wearPerTurn — прочность / износ в ход
// allowedTerrain — допустимые типы тайлов для строительства
const BUILDING_DEFS = {
    administration: {
        name: 'Администрация', symbol: 'ADM', color: '#2e86c1', texture: 'administration',
        cost: { money: 2000, wood: 20, stone: 40 },
        production: {}, consumption: { energy: 8 },
        workers: 3, populationCapacity: 60, maxDurability: 100,
        wearPerTurn: 0.4, allowedTerrain: ['plain'],
        description: 'Обязательна. Обеспечивает жильё на 60 чел. Без неё ничего не построить.'
    },
    house: {
        name: 'Жилой дом', symbol: 'HOM', color: '#d4ac0d', texture: 'house',
        cost: { money: 250, wood: 10, stone: 3 },
        production: {}, consumption: {},
        workers: 0, populationCapacity: 10, maxDurability: 100,
        wearPerTurn: 0.20, allowedTerrain: ['plain', 'forest'],
        description: 'Жильё для 10 жителей. Немедленно привлекает новых жителей.'
    },
    farm: {
        name: 'Ферма', symbol: 'FRM', color: '#2e7d32', texture: 'farm',
        cost: { money: 350, wood: 10 },
        production: { food: 15 }, consumption: {},
        workers: 3, populationCapacity: 0, maxDurability: 100,
        wearPerTurn: 0.25, allowedTerrain: ['plain'],
        description: 'Производит продовольствие (+15/ход). Стройте несколько по мере роста.'
    },
    sawmill: {
        name: 'Лесопилка', symbol: 'SAW', color: '#7d6608', texture: 'sawmill',
        cost: { money: 500, wood: 5 },
        production: { wood: 10 }, consumption: {},
        workers: 3, populationCapacity: 0, maxDurability: 100,
        wearPerTurn: 0.65, allowedTerrain: ['plain', 'forest'],
        description: 'Добывает дерево (+10/ход). Бонус +50% в лесу.'
    },
    quarry: {
        name: 'Карьер', symbol: 'QRY', color: '#797d7f', texture: 'career',
        cost: { money: 700 },
        production: { stone: 8 }, consumption: {},
        workers: 4, populationCapacity: 0, maxDurability: 100,
        wearPerTurn: 0.55, allowedTerrain: ['plain', 'mountain'],
        description: 'Добывает камень (+8/ход). Бонус +50% в горах.'
    },
    mine: {
        name: 'Шахта', symbol: 'MIN', color: '#5d6d7e', texture: 'mine',
        cost: { money: 2500, wood: 20, stone: 50 },
        production: { metal: 5 }, consumption: { energy: 12, fuel: 1 },
        workers: 6, populationCapacity: 0, maxDurability: 100,
        wearPerTurn: 0.85, allowedTerrain: ['ore_deposit', 'mountain'],
        description: 'Добывает металл (+5/ход). Требует энергию и топливо. Только в горах или руднике.'
    },
    power_plant: {
        name: 'Электростанция', symbol: 'PWR', color: '#f39c12', texture: 'power_plant',
        cost: { money: 2200, stone: 60 },
        production: { energy: 45 }, consumption: { fuel: 3 },
        workers: 4, populationCapacity: 0, maxDurability: 100,
        wearPerTurn: 0.45, allowedTerrain: ['plain'],
        description: 'Производит 45 энергии/ход. Потребляет 3 топлива/ход.'
    },
    warehouse: {
        name: 'Склад', symbol: 'WRH', color: '#784212', texture: 'warehouse',
        cost: { money: 600, wood: 25 },
        production: {}, consumption: {},
        workers: 1, populationCapacity: 0, maxDurability: 100,
        wearPerTurn: 0.12, allowedTerrain: ['plain', 'forest'],
        storageBonus: { wood: 200, stone: 200, metal: 150, fuel: 100, food: 200 },
        description: 'Увеличивает лимиты хранения всех ресурсов.'
    },
    road: {
        name: 'Дорога', symbol: 'RD', color: '#5d6d7e',
        cost: { money: 60, stone: 2 },
        production: {}, consumption: {},
        workers: 0, populationCapacity: 0, maxDurability: 100,
        wearPerTurn: 0.06, allowedTerrain: ['plain', 'forest', 'mountain', 'ore_deposit'],
        logisticsBonus: 0.02,
        description: 'Ускоряет логистику (+2% к производству). Эффект суммируется.'
    },
    fuel_depot: {
        name: 'Нефтяная вышка', symbol: 'OIL', color: '#1c2833', texture: 'oil_derrick',
        cost: { money: 1400, stone: 20 },
        production: { fuel: 3 }, consumption: {},
        workers: 2, populationCapacity: 0, maxDurability: 100,
        wearPerTurn: 0.45, allowedTerrain: ['plain', 'mountain', 'ore_deposit'],
        description: 'Добывает топливо (+3/ход) для электростанций и шахт.'
    }
};
