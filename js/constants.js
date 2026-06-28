'use strict';

const TILE_SIZE  = 14;
const MAP_WIDTH  = 100;
const MAP_HEIGHT = 100;

const MONTHS = ['Январь','Февраль','Март','Апрель','Май','Июнь',
                'Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];

const TILE_COLORS = {
    water:       '#1a5276',
    plain:       '#4a7c3f',
    forest:      '#1e5922',
    mountain:    '#6d6052',
    ore_deposit: '#b8960c'
};

const TILE_NAMES = {
    water: 'Вода', plain: 'Равнина', forest: 'Лес',
    mountain: 'Горы', ore_deposit: 'Месторождение руды'
};

const BUILDING_DEFS = {
    administration: {
        name: 'Администрация', symbol: 'ADM', color: '#2e86c1',
        cost: { money: 3000, wood: 30, stone: 60 },
        production: {}, consumption: { energy: 8 },
        workers: 5, populationCapacity: 60, maxDurability: 100,
        wearPerTurn: 0.4, allowedTerrain: ['plain'],
        description: 'Обязательна. Обеспечивает жильё на 60 чел. Без неё ничего не построить.'
    },
    house: {
        name: 'Жилой дом', symbol: 'HOM', color: '#d4ac0d',
        cost: { money: 300, wood: 15, stone: 5 },
        production: {}, consumption: {},
        workers: 0, populationCapacity: 8, maxDurability: 100,
        wearPerTurn: 0.25, allowedTerrain: ['plain', 'forest'],
        description: 'Жильё для 8 жителей. Немедленно привлекает 3–4 новых жителя.'
    },
    farm: {
        name: 'Ферма', symbol: 'FRM', color: '#2e7d32',
        cost: { money: 400, wood: 15 },
        production: { food: 25 }, consumption: {},
        workers: 3, populationCapacity: 0, maxDurability: 100,
        wearPerTurn: 0.3, allowedTerrain: ['plain'],
        description: 'Производит продовольствие (+25/ход).'
    },
    sawmill: {
        name: 'Лесопилка', symbol: 'SAW', color: '#7d6608',
        cost: { money: 600, wood: 5 },
        production: { wood: 12 }, consumption: {},
        workers: 3, populationCapacity: 0, maxDurability: 100,
        wearPerTurn: 0.7, allowedTerrain: ['plain', 'forest'],
        description: 'Добывает дерево. Бонус +50% в лесу.'
    },
    quarry: {
        name: 'Карьер', symbol: 'QRY', color: '#797d7f',
        cost: { money: 800 },
        production: { stone: 8 }, consumption: {},
        workers: 4, populationCapacity: 0, maxDurability: 100,
        wearPerTurn: 0.6, allowedTerrain: ['plain', 'mountain'],
        description: 'Добывает камень. Бонус +50% в горах.'
    },
    mine: {
        name: 'Шахта', symbol: 'MIN', color: '#5d6d7e',
        cost: { money: 2000, wood: 20, stone: 40 },
        production: { metal: 6 }, consumption: { energy: 10, fuel: 1 },
        workers: 6, populationCapacity: 0, maxDurability: 100,
        wearPerTurn: 0.9, allowedTerrain: ['ore_deposit', 'mountain'],
        description: 'Добывает металл. Только в горах или руднике.'
    },
    power_plant: {
        name: 'Электростанция', symbol: 'PWR', color: '#f39c12',
        cost: { money: 2000, stone: 60 },
        production: { energy: 40 }, consumption: { fuel: 3 },
        workers: 4, populationCapacity: 0, maxDurability: 100,
        wearPerTurn: 0.5, allowedTerrain: ['plain'],
        description: 'Производит 40 энергии. Потребляет 3 топлива/ход.'
    },
    warehouse: {
        name: 'Склад', symbol: 'WRH', color: '#784212',
        cost: { money: 500, wood: 30 },
        production: {}, consumption: {},
        workers: 1, populationCapacity: 0, maxDurability: 100,
        wearPerTurn: 0.15, allowedTerrain: ['plain', 'forest'],
        storageBonus: { wood: 200, stone: 200, metal: 100, fuel: 80, food: 150 },
        description: 'Увеличивает лимиты хранения.'
    },
    road: {
        name: 'Дорога', symbol: 'RD', color: '#5d6d7e',
        cost: { money: 80, stone: 3 },
        production: {}, consumption: {},
        workers: 0, populationCapacity: 0, maxDurability: 100,
        wearPerTurn: 0.08, allowedTerrain: ['plain', 'forest', 'mountain', 'ore_deposit'],
        logisticsBonus: 0.02,
        description: 'Ускоряет логистику (+2% производство).'
    },
    fuel_depot: {
        name: 'Нефтяная вышка', symbol: 'OIL', color: '#1c2833',
        cost: { money: 1200, stone: 20 },
        production: { fuel: 4 }, consumption: {},
        workers: 2, populationCapacity: 0, maxDurability: 100,
        wearPerTurn: 0.5, allowedTerrain: ['plain', 'mountain', 'ore_deposit'],
        description: 'Добывает топливо для электростанций и шахт.'
    }
};

const BASE_RESOURCE_LIMITS = {
    wood: 300, stone: 300, metal: 100, fuel: 60, food: 200
};

const STARTING_RESOURCES = {
    money: 10000, energy: 0, population: 50,
    wood: 150, stone: 120, metal: 0, fuel: 30, food: 80
};

// ── Game balance constants ─────────────────────────────────────────────────
const REPAIR_COST_PER_POINT    = 8;
const SALARY_PER_WORKER        = 50;
const TAX_PER_PERSON           = 8;
const POP_GROWTH_RATE          = 0.15;   // fraction of free housing that fills per year
const YEARLY_MAINTENANCE_RATE  = 0.04;
const WORKER_RATIO             = 0.40;   // fraction of population that are workers
const FOOD_CONSUMPTION_DIVISOR = 15;    // 1 food per N population per turn
