'use strict';
// UI / map constants — всё что не связано с балансом игры.
// Числа баланса находятся в js/balance.js.

const TILE_SIZE   = 14;
const MAP_WIDTH   = 100;
const MAP_HEIGHT  = 100;
const ADMIN_RANGE = 10;   // макс. расстояние от администрации для строительства

const MONTHS = ['Январь','Февраль','Март','Апрель','Май','Июнь',
                'Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];

const TILE_COLORS = {
    water:       '#1a5276',
    plain:       '#4a7c3f',
    forest:      '#1e5922',
    mountain:    '#6d6052',
    ore_deposit: '#b8960c',
    oil_field:   '#2a1f0e'
};

const TILE_NAMES = {
    water: 'Вода', plain: 'Равнина', forest: 'Лес',
    mountain: 'Горы', ore_deposit: 'Месторождение руды',
    oil_field: 'Нефтяное месторождение'
};
