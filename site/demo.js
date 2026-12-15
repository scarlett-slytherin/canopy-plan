export const demoProject = {
  name: 'Saturday Makers Market',
  venue: 'Harbor Junction',
  zones: [
    { id: 'arcade', name: 'Brick Arcade', description: 'West side, off Dock Street' },
    { id: 'hall', name: 'Tram Hall', description: 'East side, by the tram stop' },
  ],
  vendors: [
    { id: 'coffee', name: 'Coffee Counter', category: 'Drinks', needsPower: true, needsStepFree: true, footprint: 'wide', priority: true, preferredZone: 'arcade', originalBay: 'A1' },
    { id: 'loaf', name: 'Loaf & Lark', category: 'Bakery', needsPower: true, needsStepFree: false, footprint: 'standard', priority: false, preferredZone: 'arcade', originalBay: 'A2' },
    { id: 'flowers', name: 'Stem & Thread', category: 'Flowers', needsPower: false, needsStepFree: false, footprint: 'standard', priority: false, preferredZone: 'arcade', originalBay: 'A3' },
    { id: 'clay', name: 'Salt Kiln', category: 'Ceramics', needsPower: false, needsStepFree: false, footprint: 'wide', priority: false, preferredZone: 'arcade', originalBay: 'A4' },
    { id: 'books', name: 'Corner Chapter', category: 'Books', needsPower: false, needsStepFree: true, footprint: 'standard', priority: false, preferredZone: 'hall', originalBay: 'B1' },
    { id: 'tacos', name: 'Little Ember Tacos', category: 'Hot food', needsPower: true, needsStepFree: false, footprint: 'standard', priority: true, preferredZone: 'hall', originalBay: 'B2' },
    { id: 'prints', name: 'Mossline Press', category: 'Prints', needsPower: false, needsStepFree: false, footprint: 'standard', priority: false, preferredZone: 'hall', originalBay: 'B3' },
    { id: 'preserves', name: 'Wild Jar', category: 'Preserves', needsPower: false, needsStepFree: false, footprint: 'wide', priority: false, preferredZone: 'hall', originalBay: 'B4' },
  ],
  bays: [
    { id: 'A1', label: 'A1', zone: 'arcade', row: 1, col: 1, power: true, stepFree: true, wide: true, closed: false },
    { id: 'A2', label: 'A2', zone: 'arcade', row: 1, col: 2, power: true, stepFree: true, wide: false, closed: false },
    { id: 'A3', label: 'A3', zone: 'arcade', row: 1, col: 3, power: false, stepFree: true, wide: false, closed: false },
    { id: 'A4', label: 'A4', zone: 'arcade', row: 2, col: 1, power: false, stepFree: false, wide: true, closed: false },
    { id: 'A5', label: 'A5', zone: 'arcade', row: 2, col: 2, power: false, stepFree: true, wide: true, closed: false },
    { id: 'B1', label: 'B1', zone: 'hall', row: 1, col: 1, power: true, stepFree: true, wide: true, closed: false },
    { id: 'B2', label: 'B2', zone: 'hall', row: 1, col: 2, power: true, stepFree: true, wide: false, closed: false },
    { id: 'B3', label: 'B3', zone: 'hall', row: 1, col: 3, power: false, stepFree: true, wide: false, closed: false },
    { id: 'B4', label: 'B4', zone: 'hall', row: 2, col: 1, power: false, stepFree: false, wide: true, closed: false },
    { id: 'B5', label: 'B5', zone: 'hall', row: 2, col: 2, power: false, stepFree: true, wide: true, closed: false },
  ],
};

export const rainClosures = ['A1', 'A4', 'B2'];
