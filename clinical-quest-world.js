(() => {
  'use strict';

  /**
   * Clinical Quest — Top-Down 16-bit/32-bit Cozy Pixel-Art Hospital Engine
   * 15x10 tile rooms @ 32px/tile (480x320 native crisp pixel canvas).
   * Original procedural pixel art inspired by cozy pastel hospital RPG aesthetics.
   */

  const TILE = 32;
  const COLS = 15;
  const ROWS = 10;
  const CANVAS_W = COLS * TILE; // 480
  const CANVAS_H = ROWS * TILE; // 320

  const PALETTE = {
    outline: '#343946',
    wallTop: '#8bc9a8',
    wallFace: '#d9ece4',
    wallBase: '#b5d6c8',
    floorA: '#f6ede0',
    floorB: '#f0e5d5',
    pathFill: '#d2e7f0',
    pathEdge: '#a9cedf',
    counterTop: '#8ad0ad',
    counterTrim: '#6db592',
    counterFront: '#f6f8f7',
    counterShadow: '#b8c6cc',
    wood: '#b98862',
    woodDark: '#8a5d3e',
    sofa: '#87c1b2',
    sofaDark: '#649e8f',
    bedFrame: '#cbd5dc',
    bedSheet: '#fffdf9',
    glass: '#bfe4f2',
    glassHi: '#e6f7fc',
    leafDark: '#4f9959',
    leafMid: '#6fc076',
    leafLight: '#9be097',
    pot: '#d38a66',
    gold: '#f2c14e',
    rose: '#f29cb5',
    peach: '#f0b199',
    cream: '#fffcf7'
  };

  // ==================== ROOM DEFINITIONS (ALL 10 DEPARTMENTS) ====================
  function createRooms() {
    return {
      lobby: {
        id: 'lobby',
        nameTh: 'โถงต้อนรับและประชาสัมพันธ์',
        nameEn: 'Main Lobby & Reception',
        floorStyle: 'lobby',
        wallTint: '#8bc9a8',
        spawn: { x: 7.5, y: 6.8 },
        doors: [
          { id: 'd_anc', x: 3, y: 0, w: 1, h: 1, to: 'anc', toX: 7.5, toY: 8.2, label: 'ANC' },
          { id: 'd_lr', x: 7, y: 0, w: 1, h: 1, to: 'labour_ward', toX: 7.5, toY: 8.2, label: 'ห้องคลอด' },
          { id: 'd_er', x: 11, y: 0, w: 1, h: 1, to: 'ob_er', toX: 7.5, toY: 8.2, label: 'OB ER' },
          { id: 'd_gyn', x: 0, y: 5, w: 1, h: 1, to: 'gyn_clinic', toX: 13.2, toY: 5.5, label: 'GYN Wing' },
          { id: 'd_pp', x: 14, y: 5, w: 1, h: 1, to: 'postpartum', toX: 1.8, toY: 5.5, label: 'Ward / Exam' }
        ],
        furniture: [
          // Reception U-counter (like reference image!)
          { type: 'counter', x: 5, y: 2, w: 1, h: 3, solid: true },
          { type: 'counter', x: 6, y: 4, w: 3, h: 1, solid: true },
          { type: 'counter', x: 9, y: 2, w: 1, h: 3, solid: true },
          { type: 'desk_book', x: 7, y: 4, w: 1, h: 1, solid: false },
          { type: 'monitor_console', x: 8, y: 2, w: 1, h: 1, solid: true },
          { type: 'bookshelf', x: 1, y: 1, w: 2, h: 1, solid: true },
          { type: 'water_cooler', x: 1, y: 2, w: 1, h: 1, solid: true },
          { type: 'sofa_v', x: 1, y: 6, w: 1, h: 2, solid: true },
          { type: 'plant', x: 4, y: 1, w: 1, h: 1, solid: true },
          { type: 'plant', x: 10, y: 1, w: 1, h: 1, solid: true },
          { type: 'plant', x: 5, y: 7, w: 1, h: 1, solid: true },
          { type: 'plant', x: 9, y: 7, w: 1, h: 1, solid: true },
          { type: 'mission_board', x: 12, y: 1, w: 2, h: 1, solid: true, interactId: 'mission_board', interactLabel: 'กระดานภารกิจ CTA' },
          { type: 'locker', x: 12, y: 7, w: 1, h: 1, solid: true, interactId: 'customize_avatar', interactLabel: 'ปรับแต่งตัวละคร' },
          { type: 'chair_row', x: 6, y: 8, w: 3, h: 1, solid: true }
        ],
        npcs: [
          {
            id: 'npc_reception',
            nameTh: 'พยาบาลต้อนรับ',
            sprite: 'nurse_pink',
            x: 7.5,
            y: 3.1,
            dir: 'down',
            action: 'open_mission_board',
            interactLabel: 'คุยกับพยาบาลต้อนรับ',
            dialogueTh: 'สวัสดีค่ะคุณหมอนิสิต! ยินดีต้อนรับสู่โรงพยาบาล Clinical Quest ค่ะ ตอนนี้เปิดครบทั้ง 21 หัตถการ CTA (Week 1 + 5 Weeks หลัง) ทั่วทุกแผนกแล้วค่ะ เดินเข้าแผนกต่างๆ หรือเปิดกระดานภารกิจเพื่อเริ่มฝึกได้เลยนะคะ'
          },
          {
            id: 'npc_lobby_doc',
            nameTh: 'อ.แพทย์สูติ-นรีเวช',
            sprite: 'doctor_glasses',
            x: 3.5,
            y: 2.5,
            dir: 'down',
            action: 'open_help',
            interactLabel: 'คุยกับ อ.แพทย์',
            dialogueTh: 'เคล็ดลับการสอบ CTA: ตอบเป็นลำดับตั้งแต่ข้อบ่งชี้ ข้อห้าม ภาวะแทรกซ้อน เตรียมอุปกรณ์ เตรียมผู้ป่วย ขั้นตอนทำหัตถการ จนถึงการดูแลหลังทำ — ระวังหัวข้อตัวหนาสีน้ำเงินที่เป็นจุดบังคับผ่านด้วยนะครับ!'
          }
        ]
      },

      labour_ward: {
        id: 'labour_ward',
        nameTh: 'ห้องคลอด (Labour & Delivery Ward)',
        nameEn: 'Labour & Delivery Ward',
        floorStyle: 'ward',
        wallTint: '#6fb6a8',
        spawn: { x: 7.5, y: 7.8 },
        doors: [
          { id: 'd_back', x: 7, y: 9, w: 1, h: 1, to: 'lobby', toX: 7.5, toY: 1.6, label: 'กลับโถงหลัก' }
        ],
        furniture: [
          { type: 'window', x: 3, y: 0, w: 2, h: 1, solid: true },
          { type: 'window', x: 10, y: 0, w: 2, h: 1, solid: true },
          { type: 'bed', x: 6, y: 2, w: 2, h: 2, solid: true, blanket: '#8ad0ad' },
          { type: 'fetal_monitor', x: 8, y: 2, w: 1, h: 1, solid: true },
          { type: 'med_cart', x: 5, y: 2, w: 1, h: 1, solid: true },
          { type: 'bed', x: 2, y: 5, w: 2, h: 2, solid: true, blanket: '#f2b5a0' },
          { type: 'counter', x: 11, y: 2, w: 2, h: 1, solid: true },
          { type: 'sink', x: 13, y: 2, w: 1, h: 1, solid: true },
          { type: 'plant', x: 1, y: 1, w: 1, h: 1, solid: true },
          { type: 'plant', x: 13, y: 7, w: 1, h: 1, solid: true }
        ],
        npcs: [
          {
            id: 'npc_lr_nurse',
            nameTh: 'พี่พยาบาลห้องคลอด',
            sprite: 'nurse_pink',
            x: 7.5,
            y: 4.5,
            dir: 'down',
            action: 'open_department',
            departmentId: 'labour_ward',
            highlightMission: 'cta_w1_03_normal_labor',
            interactLabel: 'เปิดภารกิจ CTA ห้องคลอด (5 หัตถการ)'
          },
          {
            id: 'npc_lr_patient',
            nameTh: 'ผู้คลอด เตียง 1',
            sprite: 'patient',
            x: 7.0,
            y: 2.6,
            dir: 'down',
            action: 'open_department',
            departmentId: 'labour_ward',
            interactLabel: 'ประเมินผู้คลอด เตียง 1'
          }
        ]
      },

      anc: {
        id: 'anc',
        nameTh: 'คลินิกฝากครรภ์ (ANC)',
        nameEn: 'Antenatal Clinic',
        floorStyle: 'clinic',
        wallTint: '#87c5a4',
        spawn: { x: 7.5, y: 7.8 },
        doors: [
          { id: 'd_back', x: 7, y: 9, w: 1, h: 1, to: 'lobby', toX: 3.5, toY: 1.6, label: 'กลับโถงหลัก' }
        ],
        furniture: [
          { type: 'window', x: 5, y: 0, w: 2, h: 1, solid: true },
          { type: 'window', x: 9, y: 0, w: 2, h: 1, solid: true },
          { type: 'bed', x: 9, y: 3, w: 2, h: 2, solid: true, blanket: '#f5cfa0' },
          { type: 'counter', x: 3, y: 3, w: 3, h: 1, solid: true },
          { type: 'bookshelf', x: 1, y: 1, w: 2, h: 1, solid: true },
          { type: 'plant', x: 13, y: 1, w: 1, h: 1, solid: true },
          { type: 'plant', x: 1, y: 7, w: 1, h: 1, solid: true }
        ],
        npcs: [
          {
            id: 'npc_anc_doc',
            nameTh: 'แพทย์คลินิกฝากครรภ์',
            sprite: 'doctor_glasses',
            x: 4.5,
            y: 4.5,
            dir: 'down',
            action: 'open_department',
            departmentId: 'anc',
            interactLabel: 'ดูภารกิจคลินิกฝากครรภ์ (ANC)'
          }
        ]
      },

      ob_er: {
        id: 'ob_er',
        nameTh: 'ห้องฉุกเฉินทางสูติ-นรีเวช (OB-GYN ER)',
        nameEn: 'Obstetric Emergency Room',
        floorStyle: 'er',
        wallTint: '#e59884',
        spawn: { x: 7.5, y: 7.8 },
        doors: [
          { id: 'd_back', x: 7, y: 9, w: 1, h: 1, to: 'lobby', toX: 11.5, toY: 1.6, label: 'กลับโถงหลัก' }
        ],
        furniture: [
          { type: 'bed', x: 5, y: 2, w: 2, h: 2, solid: true, blanket: '#e8a293' },
          { type: 'fetal_monitor', x: 7, y: 2, w: 1, h: 1, solid: true },
          { type: 'med_cart', x: 4, y: 2, w: 1, h: 1, solid: true },
          { type: 'bed', x: 10, y: 2, w: 2, h: 2, solid: true, blanket: '#e8a293' },
          { type: 'counter', x: 1, y: 5, w: 2, h: 1, solid: true },
          { type: 'plant', x: 13, y: 7, w: 1, h: 1, solid: true }
        ],
        npcs: [
          {
            id: 'npc_er_nurse',
            nameTh: 'พยาบาลห้องฉุกเฉิน OB',
            sprite: 'nurse_mint',
            x: 7.5,
            y: 4.8,
            dir: 'down',
            action: 'open_department',
            departmentId: 'ob_er',
            interactLabel: 'ดูภารกิจห้องฉุกเฉิน OB-GYN'
          }
        ]
      },

      gyn_clinic: {
        id: 'gyn_clinic',
        nameTh: 'คลินิกนรีเวชและวางแผนครอบครัว',
        nameEn: 'Gynecology & FP Clinic',
        floorStyle: 'clinic',
        wallTint: '#91b9d8',
        spawn: { x: 12.8, y: 5.5 },
        doors: [
          { id: 'd_lobby', x: 14, y: 5, w: 1, h: 1, to: 'lobby', toX: 1.6, toY: 5.5, label: 'กลับโถงหลัก' },
          { id: 'd_gyn_exam', x: 7, y: 0, w: 1, h: 1, to: 'gyn_exam', toX: 7.5, toY: 8.2, label: 'ห้องตรวจภายใน' },
          { id: 'd_or', x: 0, y: 5, w: 1, h: 1, to: 'or_theatre', toX: 13.2, toY: 5.5, label: 'ห้องผ่าตัด OR' }
        ],
        furniture: [
          { type: 'counter', x: 4, y: 3, w: 3, h: 1, solid: true },
          { type: 'bookshelf', x: 10, y: 1, w: 2, h: 1, solid: true },
          { type: 'sofa_v', x: 2, y: 6, w: 1, h: 2, solid: true },
          { type: 'plant', x: 1, y: 1, w: 1, h: 1, solid: true },
          { type: 'plant', x: 12, y: 7, w: 1, h: 1, solid: true }
        ],
        npcs: [
          {
            id: 'npc_gyn_doc',
            nameTh: 'แพทย์คลินิกนรีเวช',
            sprite: 'doctor_glasses',
            x: 5.5,
            y: 4.6,
            dir: 'down',
            action: 'open_department',
            departmentId: 'gyn_clinic',
            interactLabel: 'ดูภารกิจวางแผนครอบครัว (IUD / ยาฝัง)'
          }
        ]
      },

      gyn_exam: {
        id: 'gyn_exam',
        nameTh: 'ห้องตรวจภายในและหัตถการนรีเวช',
        nameEn: 'Gynecology Examination Room',
        floorStyle: 'ward',
        wallTint: '#b6a4d6',
        spawn: { x: 7.5, y: 7.8 },
        doors: [
          { id: 'd_back', x: 7, y: 9, w: 1, h: 1, to: 'gyn_clinic', toX: 7.5, toY: 1.6, label: 'กลับคลินิกนรีเวช' }
        ],
        furniture: [
          { type: 'bed', x: 6, y: 2, w: 2, h: 2, solid: true, blanket: '#c9b8e6' },
          { type: 'med_cart', x: 9, y: 2, w: 1, h: 1, solid: true },
          { type: 'sink', x: 12, y: 2, w: 1, h: 1, solid: true },
          { type: 'counter', x: 2, y: 2, w: 2, h: 1, solid: true },
          { type: 'plant', x: 1, y: 7, w: 1, h: 1, solid: true }
        ],
        npcs: [
          {
            id: 'npc_gyn_exam_nurse',
            nameTh: 'พยาบาลห้องตรวจภายใน',
            sprite: 'nurse_pink',
            x: 7.5,
            y: 4.8,
            dir: 'down',
            action: 'open_department',
            departmentId: 'gyn_exam',
            interactLabel: 'ดูภารกิจตรวจภายใน & หัตถการ OPD'
          }
        ]
      },

      or_theatre: {
        id: 'or_theatre',
        nameTh: 'ห้องผ่าตัดและหัตถการใหญ่ (OR)',
        nameEn: 'Operating Theatre',
        floorStyle: 'or',
        wallTint: '#76a9b8',
        spawn: { x: 12.8, y: 5.5 },
        doors: [
          { id: 'd_back', x: 14, y: 5, w: 1, h: 1, to: 'gyn_clinic', toX: 1.6, toY: 5.5, label: 'กลับคลินิกนรีเวช' }
        ],
        furniture: [
          { type: 'bed', x: 6, y: 3, w: 2, h: 2, solid: true, blanket: '#89c4ce' },
          { type: 'fetal_monitor', x: 8, y: 3, w: 1, h: 1, solid: true },
          { type: 'med_cart', x: 5, y: 3, w: 1, h: 1, solid: true },
          { type: 'sink', x: 2, y: 1, w: 2, h: 1, solid: true },
          { type: 'counter', x: 10, y: 1, w: 2, h: 1, solid: true }
        ],
        npcs: [
          {
            id: 'npc_or_nurse',
            nameTh: 'พยาบาลห้องผ่าตัด (Scrub Nurse)',
            sprite: 'nurse_mint',
            x: 7.5,
            y: 6.0,
            dir: 'down',
            action: 'open_department',
            departmentId: 'or_theatre',
            interactLabel: 'ดูภารกิจห้องผ่าตัด (Curettage / MVA)'
          }
        ]
      },

      postpartum: {
        id: 'postpartum',
        nameTh: 'หอผู้ป่วยหลังคลอด (Postpartum Ward)',
        nameEn: 'Postpartum Ward',
        floorStyle: 'ward',
        wallTint: '#e6a6b8',
        spawn: { x: 1.8, y: 5.5 },
        doors: [
          { id: 'd_lobby', x: 0, y: 5, w: 1, h: 1, to: 'lobby', toX: 13.2, toY: 5.5, label: 'กลับโถงหลัก' },
          { id: 'd_station', x: 7, y: 0, w: 1, h: 1, to: 'nursing_station', toX: 7.5, toY: 8.2, label: 'เคาน์เตอร์พยาบาล' },
          { id: 'd_exam', x: 14, y: 5, w: 1, h: 1, to: 'exam_room', toX: 1.8, toY: 5.5, label: 'ห้องสอบ CTA' }
        ],
        furniture: [
          { type: 'bed', x: 3, y: 2, w: 2, h: 2, solid: true, blanket: '#f2b8c6' },
          { type: 'bed', x: 10, y: 2, w: 2, h: 2, solid: true, blanket: '#f2b8c6' },
          { type: 'plant', x: 1, y: 1, w: 1, h: 1, solid: true },
          { type: 'plant', x: 13, y: 7, w: 1, h: 1, solid: true },
          { type: 'water_cooler', x: 12, y: 1, w: 1, h: 1, solid: true }
        ],
        npcs: [
          {
            id: 'npc_pp_nurse',
            nameTh: 'พยาบาลหอผู้ป่วยหลังคลอด',
            sprite: 'nurse_pink',
            x: 7.5,
            y: 4.8,
            dir: 'down',
            action: 'open_department',
            departmentId: 'postpartum',
            interactLabel: 'ทบทวนการดูแลหลังคลอด'
          }
        ]
      },

      nursing_station: {
        id: 'nursing_station',
        nameTh: 'เคาน์เตอร์พยาบาลและสถิติการฝึก',
        nameEn: 'Nursing Station & Analytics',
        floorStyle: 'lobby',
        wallTint: '#d9a97c',
        spawn: { x: 7.5, y: 7.8 },
        doors: [
          { id: 'd_back', x: 7, y: 9, w: 1, h: 1, to: 'postpartum', toX: 7.5, toY: 1.6, label: 'กลับหอผู้ป่วย' }
        ],
        furniture: [
          { type: 'counter', x: 4, y: 3, w: 7, h: 1, solid: true },
          { type: 'monitor_console', x: 6, y: 2, w: 1, h: 1, solid: true },
          { type: 'monitor_console', x: 8, y: 2, w: 1, h: 1, solid: true },
          { type: 'bookshelf', x: 1, y: 1, w: 2, h: 1, solid: true },
          { type: 'bookshelf', x: 12, y: 1, w: 2, h: 1, solid: true },
          { type: 'plant', x: 2, y: 7, w: 1, h: 1, solid: true },
          { type: 'plant', x: 12, y: 7, w: 1, h: 1, solid: true }
        ],
        npcs: [
          {
            id: 'npc_station_head',
            nameTh: 'หัวหน้าพยาบาล (สถิติการฝึก)',
            sprite: 'nurse_mint',
            x: 7.5,
            y: 4.6,
            dir: 'down',
            action: 'open_analytics',
            interactLabel: 'ดูสถิติคะแนน & จุดที่มักพลาด'
          }
        ]
      },

      exam_room: {
        id: 'exam_room',
        nameTh: 'ห้องสอบทักษะทางคลินิก (OSCE / CTA Room)',
        nameEn: 'Clinical Skills Examination Room',
        floorStyle: 'clinic',
        wallTint: '#c87942',
        spawn: { x: 1.8, y: 5.5 },
        doors: [
          { id: 'd_back', x: 0, y: 5, w: 1, h: 1, to: 'postpartum', toX: 13.2, toY: 5.5, label: 'กลับหอผู้ป่วย' }
        ],
        furniture: [
          { type: 'bed', x: 9, y: 2, w: 2, h: 2, solid: true, blanket: '#e3c099' },
          { type: 'counter', x: 4, y: 2, w: 3, h: 1, solid: true },
          { type: 'desk_book', x: 5, y: 2, w: 1, h: 1, solid: false },
          { type: 'mission_board', x: 12, y: 1, w: 2, h: 1, solid: true, interactId: 'open_exam_hub', interactLabel: 'เข้าสู่โหมดสอบ CTA' },
          { type: 'plant', x: 12, y: 7, w: 1, h: 1, solid: true }
        ],
        npcs: [
          {
            id: 'npc_examiner',
            nameTh: 'อาจารย์ผู้คุมสอบ CTA',
            sprite: 'examiner',
            x: 6.0,
            y: 4.5,
            dir: 'down',
            action: 'open_exam_hub',
            interactLabel: 'เข้าสอบ CTA (โหมด Examination / Challenge)'
          }
        ]
      }
    };
  }

  // ==================== PIXEL ART DRAWING HELPERS ====================
  function pxRect(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  function outlinedBox(ctx, x, y, w, h, fill, border = PALETTE.outline) {
    pxRect(ctx, x, y, w, h, border);
    pxRect(ctx, x + 2, y + 2, w - 4, h - 4, fill);
  }

  function drawFloorAndWalls(ctx, room, tick) {
    // Base checkerboard warm cream tiles
    for (let r = 1; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const isAlt = (r + c) % 2 === 0;
        let col = isAlt ? PALETTE.floorA : PALETTE.floorB;
        if (room.floorStyle === 'er') col = isAlt ? '#f9f0e8' : '#f3e7dc';
        if (room.floorStyle === 'or') col = isAlt ? '#eef5f4' : '#e5efee';
        pxRect(ctx, c * TILE, r * TILE, TILE, TILE, col);
        // Subtle pixel tile grout
        pxRect(ctx, c * TILE, r * TILE, TILE, 1, 'rgba(73,56,45,0.05)');
        pxRect(ctx, c * TILE, r * TILE, 1, TILE, 'rgba(73,56,45,0.05)');
      }
    }

    // Pastel sky-blue guide loop (signature detail from reference image!)
    if (room.floorStyle === 'lobby') {
      // Loop around central reception
      const pathTiles = [
        [3, 1], [3, 2], [3, 3], [3, 4], [3, 5], [3, 6],
        [4, 6], [5, 6], [6, 6], [7, 6], [8, 6], [9, 6], [10, 6], [11, 6],
        [11, 5], [11, 4], [11, 3], [11, 2], [11, 1],
        [7, 1], [7, 6], [7, 7], [1, 5], [2, 5], [12, 5], [13, 5]
      ];
      pathTiles.forEach(([cx, cy]) => {
        pxRect(ctx, cx * TILE + 2, cy * TILE + 2, TILE - 4, TILE - 4, PALETTE.pathFill);
        pxRect(ctx, cx * TILE + 2, cy * TILE + 2, TILE - 4, 2, PALETTE.pathEdge);
      });
    } else {
      // Clean center aisle runner leading from main door
      for (let r = 2; r < ROWS - 1; r++) {
        pxRect(ctx, 7 * TILE + 4, r * TILE + 2, TILE - 8, TILE - 4, PALETTE.pathFill);
      }
    }

    // North wall (row 0 & upper rim of row 1)
    pxRect(ctx, 0, 0, CANVAS_W, TILE, room.wallTint || PALETTE.wallTop);
    pxRect(ctx, 0, TILE - 10, CANVAS_W, 10, PALETTE.wallFace);
    pxRect(ctx, 0, TILE - 2, CANVAS_W, 2, PALETTE.outline);
    pxRect(ctx, 0, 0, CANVAS_W, 4, PALETTE.outline);

    // Side and bottom room frame borders
    pxRect(ctx, 0, 0, 6, CANVAS_H, PALETTE.outline);
    pxRect(ctx, CANVAS_W - 6, 0, 6, CANVAS_H, PALETTE.outline);
    pxRect(ctx, 0, CANVAS_H - 6, CANVAS_W, 6, PALETTE.outline);

    // Subtle green cross clinic emblem in top-center if no door there
    const hasTopCenterDoor = room.doors.some(d => d.y === 0 && d.x === 7);
    if (!hasTopCenterDoor) {
      outlinedBox(ctx, 7 * TILE + 6, 4, 20, 22, '#f7fbf9');
      pxRect(ctx, 7 * TILE + 14, 9, 4, 12, '#5ec28c');
      pxRect(ctx, 7 * TILE + 10, 13, 12, 4, '#5ec28c');
    }

    // Draw Doors & glowing soft floor mats
    room.doors.forEach(d => {
      const dx = d.x * TILE;
      const dy = d.y * TILE;
      const pulse = Math.sin(tick * 0.08) * 0.15 + 0.85;
      if (d.y === 0) {
        outlinedBox(ctx, dx + 2, 2, TILE - 4, TILE - 2, '#eef7f4');
        pxRect(ctx, dx + 6, 6, TILE - 12, TILE - 8, '#a6d6c3');
        pxRect(ctx, dx + 4, TILE, TILE - 8, 8, `rgba(120, 190, 155, ${0.42 * pulse})`);
      } else if (d.y === ROWS - 1) {
        pxRect(ctx, dx + 2, dy + 16, TILE - 4, 16, '#78be9b');
        pxRect(ctx, dx + 4, dy + 18, TILE - 8, 10, '#d8f0e4');
      } else if (d.x === 0) {
        pxRect(ctx, 0, dy + 4, 10, TILE - 8, '#78be9b');
        pxRect(ctx, 10, dy + 6, 8, TILE - 12, `rgba(120, 190, 155, ${0.45 * pulse})`);
      } else if (d.x === COLS - 1) {
        pxRect(ctx, CANVAS_W - 10, dy + 4, 10, TILE - 8, '#78be9b');
        pxRect(ctx, CANVAS_W - 18, dy + 6, 8, TILE - 12, `rgba(120, 190, 155, ${0.45 * pulse})`);
      }
    });
  }

  function drawFurniture(ctx, f, tick, reducedMotion) {
    const x = f.x * TILE;
    const y = f.y * TILE;
    const w = f.w * TILE;
    const h = f.h * TILE;

    switch (f.type) {
      case 'counter': {
        outlinedBox(ctx, x, y, w, h, PALETTE.counterTop);
        pxRect(ctx, x + 2, y + h - 10, w - 4, 8, PALETTE.counterFront);
        pxRect(ctx, x + 2, y + h - 4, w - 4, 2, PALETTE.counterShadow);
        pxRect(ctx, x + 4, y + 4, w - 8, 3, '#aee4c9');
        break;
      }
      case 'desk_book': {
        outlinedBox(ctx, x + 6, y + 8, 20, 14, '#ffffff');
        pxRect(ctx, x + 15, y + 10, 2, 10, '#8ba3b5');
        pxRect(ctx, x + 9, y + 12, 5, 2, '#9eb5c4');
        pxRect(ctx, x + 18, y + 12, 5, 2, '#9eb5c4');
        break;
      }
      case 'monitor_console': {
        outlinedBox(ctx, x + 2, y + 2, 28, 28, '#dce4e8');
        outlinedBox(ctx, x + 6, y + 5, 20, 13, '#3c4b59');
        // Animated gentle green cross / pulse LED
        const blink = reducedMotion ? true : (Math.floor(tick / 28) % 2 === 0);
        pxRect(ctx, x + 14, y + 8, 4, 7, blink ? '#6ee0a0' : '#429e6d');
        pxRect(ctx, x + 12, y + 10, 8, 3, blink ? '#6ee0a0' : '#429e6d');
        pxRect(ctx, x + 8, y + 21, 5, 4, '#7ac6a3');
        pxRect(ctx, x + 15, y + 21, 9, 4, '#b0c0c8');
        break;
      }
      case 'fetal_monitor': {
        outlinedBox(ctx, x + 4, y + 2, 24, 28, '#e3eaee');
        outlinedBox(ctx, x + 7, y + 5, 18, 12, '#2d3f4d');
        // Moving ECG/FHR dot
        const px = reducedMotion ? 12 : ((Math.floor(tick / 4) % 12) + 9);
        pxRect(ctx, x + 9, y + 11, 14, 1, '#3d695b');
        pxRect(ctx, x + px, y + 9, 3, 4, '#78f0a8');
        pxRect(ctx, x + 8, y + 20, 4, 4, '#f28b82');
        pxRect(ctx, x + 14, y + 20, 8, 4, '#8ad0ad');
        break;
      }
      case 'bookshelf': {
        outlinedBox(ctx, x + 2, y + 2, w - 4, h - 2, '#8fa6bd');
        pxRect(ctx, x + 4, y + 6, w - 8, 9, '#516375');
        pxRect(ctx, x + 4, y + 18, w - 8, 9, '#516375');
        const colors = ['#e88a7d', '#84c9a4', '#f2cb6d', '#8cb9de', '#d89ec0', '#a9d68b'];
        for (let i = 0; i < Math.floor((w - 12) / 6); i++) {
          pxRect(ctx, x + 6 + i * 6, y + 7, 4, 8, colors[i % colors.length]);
          pxRect(ctx, x + 6 + i * 6, y + 19, 4, 8, colors[(i + 2) % colors.length]);
        }
        break;
      }
      case 'water_cooler': {
        outlinedBox(ctx, x + 6, y + 12, 20, 18, '#f5f8fa');
        outlinedBox(ctx, x + 8, y + 2, 16, 12, '#8fd1ee');
        pxRect(ctx, x + 11, y + 4, 4, 7, '#d8f2fc');
        pxRect(ctx, x + 10, y + 18, 4, 4, '#e5837d');
        pxRect(ctx, x + 18, y + 18, 4, 4, '#73b3e0');
        break;
      }
      case 'sofa_v': {
        outlinedBox(ctx, x + 2, y + 2, w - 4, h - 4, PALETTE.sofa);
        pxRect(ctx, x + 4, y + 4, 8, h - 8, PALETTE.sofaDark);
        pxRect(ctx, x + 14, y + Math.floor(h / 2) - 1, w - 18, 2, PALETTE.outline);
        break;
      }
      case 'chair_row': {
        for (let i = 0; i < f.w; i++) {
          const cx = x + i * TILE;
          outlinedBox(ctx, cx + 4, y + 6, 24, 20, PALETTE.sofa);
          pxRect(ctx, cx + 7, y + 9, 18, 5, '#a7dcd0');
        }
        break;
      }
      case 'plant': {
        // Gentle leaf sway
        const sway = reducedMotion ? 0 : Math.round(Math.sin(tick * 0.05 + x) * 1);
        // Pot
        outlinedBox(ctx, x + 8, y + 18, 16, 12, PALETTE.pot);
        pxRect(ctx, x + 6, y + 16, 20, 5, PALETTE.outline);
        pxRect(ctx, x + 8, y + 18, 16, 2, '#e8a888');
        // Foliage
        pxRect(ctx, x + 7 + sway, y + 5, 18, 12, PALETTE.outline);
        pxRect(ctx, x + 9 + sway, y + 7, 14, 9, PALETTE.leafMid);
        pxRect(ctx, x + 11 + sway, y + 4, 10, 6, PALETTE.leafLight);
        pxRect(ctx, x + 13 + sway, y + 12, 6, 4, PALETTE.leafDark);
        break;
      }
      case 'bed': {
        outlinedBox(ctx, x + 2, y + 2, w - 4, h - 4, PALETTE.bedFrame);
        pxRect(ctx, x + 5, y + 5, w - 10, h - 10, PALETTE.bedSheet);
        // Pillow
        outlinedBox(ctx, x + 8, y + 7, w - 16, 12, '#ffffff', '#b8c4cc');
        // Soft pastel blanket
        pxRect(ctx, x + 5, y + 26, w - 10, h - 33, f.blanket || '#8ad0ad');
        pxRect(ctx, x + 5, y + 26, w - 10, 4, 'rgba(255,255,255,0.45)');
        break;
      }
      case 'med_cart': {
        outlinedBox(ctx, x + 4, y + 4, 24, 24, '#f3f6f8');
        pxRect(ctx, x + 6, y + 6, 20, 8, '#9cd4ba');
        pxRect(ctx, x + 8, y + 17, 16, 3, '#b8c6cf');
        pxRect(ctx, x + 8, y + 22, 16, 3, '#b8c6cf');
        break;
      }
      case 'sink': {
        outlinedBox(ctx, x + 2, y + 4, w - 4, h - 6, '#e7eff2');
        outlinedBox(ctx, x + 6, y + 8, w - 12, h - 14, '#c8e4ef', '#89a5b5');
        pxRect(ctx, x + Math.floor(w / 2) - 2, y + 5, 4, 5, '#7c8b96');
        break;
      }
      case 'window': {
        outlinedBox(ctx, x + 4, y + 4, w - 8, 20, PALETTE.glass);
        pxRect(ctx, x + 8, y + 7, 10, 12, PALETTE.glassHi);
        pxRect(ctx, x + Math.floor(w / 2) - 1, y + 4, 2, 20, PALETTE.outline);
        break;
      }
      case 'mission_board': {
        outlinedBox(ctx, x + 2, y + 2, w - 4, h - 4, '#d9b186');
        pxRect(ctx, x + 6, y + 6, 14, 12, '#fffcf7');
        pxRect(ctx, x + 24, y + 6, 14, 12, '#fff5e4');
        pxRect(ctx, x + 42, y + 7, 14, 11, '#edf7f0');
        // Pins
        pxRect(ctx, x + 12, y + 7, 3, 3, '#e06d5e');
        pxRect(ctx, x + 30, y + 7, 3, 3, '#5ec28c');
        pxRect(ctx, x + 48, y + 8, 3, 3, '#6ea8d9');
        break;
      }
      case 'locker': {
        outlinedBox(ctx, x + 4, y + 2, 24, 28, '#9dc2d6');
        pxRect(ctx, x + 8, y + 6, 16, 10, '#d9f0fa'); // mirror
        pxRect(ctx, x + 10, y + 8, 4, 6, '#ffffff');
        pxRect(ctx, x + 18, y + 20, 4, 3, PALETTE.outline);
        break;
      }
      default:
        break;
    }
  }

  function drawCharacter(ctx, { x, y, dir = 'down', frame = 0, kind = 'player', custom = {}, badge = null, tick = 0, reducedMotion = false }) {
    const cx = Math.round(x * TILE);
    const cy = Math.round(y * TILE);
    const bob = reducedMotion ? 0 : (frame === 1 ? -1 : 0);

    // Soft ground shadow
    ctx.fillStyle = 'rgba(52, 57, 70, 0.22)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 8, 10, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Colors per sprite type
    let hair = custom.hairColor || '#4c3830';
    let skin = custom.skinTone || '#fce0c8';
    let coat = '#fffdf9';
    let inner = custom.scrubColor || '#6fc2a5';
    let hat = null;
    let glasses = false;

    if (kind === 'nurse_pink') {
      hair = '#f29cb5';
      coat = '#fff7fa';
      inner = '#f29cb5';
      hat = 'nurse';
    } else if (kind === 'nurse_mint') {
      hair = '#6b4d3e';
      coat = '#87c9ad';
      inner = '#60a688';
      hat = 'nurse';
    } else if (kind === 'doctor_glasses') {
      hair = '#3a353c';
      coat = '#fffdf9';
      inner = '#72a8cf';
      glasses = true;
    } else if (kind === 'examiner') {
      hair = '#4e5563';
      coat = '#fffdf9';
      inner = '#a96f45';
      glasses = true;
    } else if (kind === 'patient') {
      hair = '#5a4239';
      coat = '#f6d5c8';
      inner = '#e3a593';
    }

    const sx = cx - 10;
    const sy = cy - 22 + bob;

    // Legs (animated walk step)
    const legShift = frame === 1 ? 2 : (frame === 2 ? -2 : 0);
    pxRect(ctx, sx + 5, sy + 24 + (legShift > 0 ? -1 : 0), 4, 5, PALETTE.outline);
    pxRect(ctx, sx + 11, sy + 24 + (legShift < 0 ? -1 : 0), 4, 5, PALETTE.outline);
    pxRect(ctx, sx + 6, sy + 25, 2, 3, '#5d6b7d');
    pxRect(ctx, sx + 12, sy + 25, 2, 3, '#5d6b7d');

    // Body / White Coat
    outlinedBox(ctx, sx + 3, sy + 13, 14, 13, coat);
    // Inner scrub V-neck & cute stethoscope
    if (dir !== 'up') {
      pxRect(ctx, sx + 8, sy + 15, 4, 8, inner);
      if (kind === 'player' || kind === 'doctor_glasses' || kind === 'examiner') {
        pxRect(ctx, sx + 6, sy + 15, 2, 5, '#596370');
        pxRect(ctx, sx + 12, sy + 15, 2, 5, '#596370');
        pxRect(ctx, sx + 12, sy + 20, 2, 2, '#d4a355');
      }
    }

    // Arms
    pxRect(ctx, sx + 1, sy + 15, 3, 7, PALETTE.outline);
    pxRect(ctx, sx + 16, sy + 15, 3, 7, PALETTE.outline);
    pxRect(ctx, sx + 2, sy + 16, 1, 5, coat);
    pxRect(ctx, sx + 17, sy + 16, 1, 5, coat);

    // Chibi Head
    outlinedBox(ctx, sx + 2, sy + 1, 16, 14, skin);

    // Hair top + bangs
    pxRect(ctx, sx + 2, sy, 16, 6, PALETTE.outline);
    pxRect(ctx, sx + 4, sy + 1, 12, 5, hair);
    if (dir === 'up') {
      pxRect(ctx, sx + 3, sy + 3, 14, 10, hair);
    } else {
      // Side locks
      pxRect(ctx, sx + 3, sy + 4, 3, 6, hair);
      pxRect(ctx, sx + 14, sy + 4, 3, 6, hair);
      // Ponytail for player if chosen
      if (kind === 'player' && custom.hairStyle === 'ponytail') {
        pxRect(ctx, sx + 16, sy + 6, 4, 7, PALETTE.outline);
        pxRect(ctx, sx + 17, sy + 7, 2, 5, hair);
      }
      // Eyes & Blush
      const eyeOffset = dir === 'left' ? -2 : (dir === 'right' ? 2 : 0);
      pxRect(ctx, sx + 6 + eyeOffset, sy + 8, 2, 3, PALETTE.outline);
      pxRect(ctx, sx + 12 + eyeOffset, sy + 8, 2, 3, PALETTE.outline);
      // Rosy cheeks
      pxRect(ctx, sx + 4 + eyeOffset, sy + 11, 2, 1, '#f4a4b4');
      pxRect(ctx, sx + 14 + eyeOffset, sy + 11, 2, 1, '#f4a4b4');
      // Glasses for doctors
      if (glasses) {
        pxRect(ctx, sx + 5 + eyeOffset, sy + 8, 4, 1, '#58687a');
        pxRect(ctx, sx + 11 + eyeOffset, sy + 8, 4, 1, '#58687a');
        pxRect(ctx, sx + 9 + eyeOffset, sy + 9, 2, 1, '#58687a');
      }
    }

    // Nurse Cap with Green Cross (signature reference detail!)
    if (hat === 'nurse') {
      outlinedBox(ctx, sx + 4, sy - 6, 12, 7, '#ffffff');
      pxRect(ctx, sx + 9, sy - 5, 2, 5, '#54bd84');
      pxRect(ctx, sx + 8, sy - 4, 4, 3, '#54bd84');
    }

    // Floating Mission Indicator Badge (!, ✓, 🔒)
    if (badge) {
      const floatY = reducedMotion ? 0 : Math.round(Math.sin(tick * 0.1) * 2);
      const bx = cx - 8;
      const by = sy - 20 + floatY;
      const bg = badge === '!' ? '#f2c14e' : (badge === '✓' ? '#5ec28c' : '#9aa6b2');
      outlinedBox(ctx, bx, by, 16, 14, bg);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(badge, cx, by + 10);
    }
  }

  // ==================== WORLD CONTROLLER CLASS ====================
  class HospitalWorld {
    constructor(canvas, callbacks = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.canvas.width = CANVAS_W;
      this.canvas.height = CANVAS_H;
      this.ctx.imageSmoothingEnabled = false;

      this.rooms = createRooms();
      this.currentRoomId = 'lobby';
      this.callbacks = callbacks;
      this.reducedMotion = false;
      this.active = false;
      this.paused = false;

      this.player = {
        x: 7.5,
        y: 6.8,
        dir: 'up',
        frame: 0,
        stepTimer: 0,
        speed: 0.085,
        custom: {
          name: 'นิสิตแพทย์',
          hairColor: '#4c3830',
          hairStyle: 'ponytail',
          skinTone: '#fce0c8',
          scrubColor: '#6fc2a5'
        }
      };

      this.keys = {};
      this.virtualDir = null;
      this.tick = 0;
      this.fadeAlpha = 0;
      this.transitionTarget = null;
      this.nearbyInteract = null;
      this.rafId = null;

      this._onKeyDown = this._handleKeyDown.bind(this);
      this._onKeyUp = this._handleKeyUp.bind(this);
      this._onCanvasClick = this._handleCanvasClick.bind(this);
      this.canvas.addEventListener('click', this._onCanvasClick);
    }

    start() {
      if (this.active) return;
      this.active = true;
      window.addEventListener('keydown', this._onKeyDown);
      window.addEventListener('keyup', this._onKeyUp);
      const loop = () => {
        if (!this.active) return;
        this.update();
        this.render();
        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
    }

    stop() {
      this.active = false;
      window.removeEventListener('keydown', this._onKeyDown);
      window.removeEventListener('keyup', this._onKeyUp);
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.keys = {};
      this.virtualDir = null;
    }

    setPaused(flag) {
      this.paused = Boolean(flag);
      if (this.paused) {
        this.keys = {};
        this.virtualDir = null;
      }
    }

    setReducedMotion(flag) {
      this.reducedMotion = Boolean(flag);
    }

    setPlayerCustom(custom) {
      this.player.custom = { ...this.player.custom, ...custom };
    }

    teleportToRoom(roomId, customX = null, customY = null) {
      const target = this.rooms[roomId];
      if (!target) return;
      if (window.OBGYNQuestAudio) window.OBGYNQuestAudio.playSfx('door');
      if (this.reducedMotion) {
        this.currentRoomId = roomId;
        this.player.x = customX != null ? customX : target.spawn.x;
        this.player.y = customY != null ? customY : target.spawn.y;
        this.player.dir = 'down';
        if (this.callbacks.onRoomChange) this.callbacks.onRoomChange(target);
        return;
      }
      this.transitionTarget = {
        roomId,
        x: customX != null ? customX : target.spawn.x,
        y: customY != null ? customY : target.spawn.y
      };
    }

    _handleKeyDown(e) {
      if (this.paused) return;
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', ' '].includes(k)) {
        e.preventDefault();
      }
      this.keys[k] = true;

      if (k === 'e' || k === 'enter' || k === ' ') {
        this.triggerInteract();
      }
    }

    _handleKeyUp(e) {
      const k = e.key.toLowerCase();
      this.keys[k] = false;
    }

    _handleCanvasClick(e) {
      if (this.paused) return;
      const rect = this.canvas.getBoundingClientRect();
      const tx = ((e.clientX - rect.left) / rect.width) * COLS;
      const ty = ((e.clientY - rect.top) / rect.height) * ROWS;
      const room = this.rooms[this.currentRoomId];

      // Clicking directly on an NPC interacts immediately
      for (const npc of room.npcs) {
        if (Math.hypot(tx - npc.x, ty - npc.y) < 1.1) {
          this.nearbyInteract = { kind: 'npc', obj: npc, label: npc.interactLabel };
          this.triggerInteract();
          return;
        }
      }
      // Clicking on interactive furniture
      for (const f of room.furniture) {
        if (f.interactId && tx >= f.x && tx <= f.x + f.w && ty >= f.y && ty <= f.y + f.h) {
          this.nearbyInteract = { kind: 'furniture', obj: f, label: f.interactLabel };
          this.triggerInteract();
          return;
        }
      }
      // Clicking on a door travels through it
      for (const d of room.doors) {
        if (tx >= d.x - 0.3 && tx <= d.x + d.w + 0.3 && ty >= d.y - 0.3 && ty <= d.y + d.h + 0.3) {
          this.teleportToRoom(d.to, d.toX, d.toY);
          return;
        }
      }
    }

    setVirtualDir(dir) {
      this.virtualDir = dir;
    }

    triggerInteract() {
      if (!this.nearbyInteract || !this.callbacks.onInteract) return;
      if (window.OBGYNQuestAudio) window.OBGYNQuestAudio.playSfx('blip');
      this.callbacks.onInteract(this.nearbyInteract);
    }

    _collides(nx, ny) {
      const r = 0.28;
      // Room wall boundaries (allow walking slightly into door openings)
      const room = this.rooms[this.currentRoomId];
      const inDoor = room.doors.some(d =>
        nx >= d.x + 0.1 && nx <= d.x + d.w - 0.1 &&
        ny >= d.y - 0.1 && ny <= d.y + d.h + 0.1
      );
      if (!inDoor) {
        if (nx - r < 0.3 || nx + r > COLS - 0.3 || ny - r < 1.15 || ny + r > ROWS - 0.3) {
          return true;
        }
      }

      // Solid furniture AABB
      for (const f of room.furniture) {
        if (!f.solid) continue;
        if (nx + r > f.x + 0.08 && nx - r < f.x + f.w - 0.08 &&
            ny + r > f.y + 0.18 && ny - r < f.y + f.h - 0.05) {
          return true;
        }
      }

      // NPC collision
      for (const npc of room.npcs) {
        if (Math.hypot(nx - npc.x, ny - npc.y) < 0.62) {
          return true;
        }
      }
      return false;
    }

    update() {
      this.tick++;

      // Smooth fade transition between rooms
      if (this.transitionTarget) {
        this.fadeAlpha = Math.min(1, this.fadeAlpha + 0.12);
        if (this.fadeAlpha >= 1) {
          const { roomId, x, y } = this.transitionTarget;
          this.currentRoomId = roomId;
          this.player.x = x;
          this.player.y = y;
          this.transitionTarget = null;
          if (this.callbacks.onRoomChange) {
            this.callbacks.onRoomChange(this.rooms[roomId]);
          }
        }
        return;
      } else if (this.fadeAlpha > 0) {
        this.fadeAlpha = Math.max(0, this.fadeAlpha - 0.1);
      }

      if (this.paused) return;

      let dx = 0;
      let dy = 0;
      if (this.keys['w'] || this.keys['arrowup'] || this.virtualDir === 'up') dy -= 1;
      if (this.keys['s'] || this.keys['arrowdown'] || this.virtualDir === 'down') dy += 1;
      if (this.keys['a'] || this.keys['arrowleft'] || this.virtualDir === 'left') dx -= 1;
      if (this.keys['d'] || this.keys['arrowright'] || this.virtualDir === 'right') dx += 1;

      if (dx !== 0 || dy !== 0) {
        if (Math.abs(dx) > Math.abs(dy)) this.player.dir = dx < 0 ? 'left' : 'right';
        else this.player.dir = dy < 0 ? 'up' : 'down';

        const len = Math.hypot(dx, dy);
        const mx = (dx / len) * this.player.speed;
        const my = (dy / len) * this.player.speed;

        if (!this._collides(this.player.x + mx, this.player.y)) this.player.x += mx;
        if (!this._collides(this.player.x, this.player.y + my)) this.player.y += my;

        this.player.stepTimer++;
        if (this.player.stepTimer % 8 === 0) {
          this.player.frame = (this.player.frame + 1) % 3;
        }
      } else {
        this.player.frame = 0;
      }

      // Check door triggers
      const room = this.rooms[this.currentRoomId];
      for (const d of room.doors) {
        const dcx = d.x + d.w / 2;
        const dcy = d.y + d.h / 2;
        if (Math.hypot(this.player.x - dcx, this.player.y - dcy) < 0.72) {
          this.teleportToRoom(d.to, d.toX, d.toY);
          return;
        }
      }

      // Check proximity interaction
      let found = null;
      let bestDist = 1.45;
      for (const npc of room.npcs) {
        const dist = Math.hypot(this.player.x - npc.x, this.player.y - npc.y);
        if (dist < bestDist) {
          bestDist = dist;
          found = { kind: 'npc', obj: npc, label: npc.interactLabel, x: npc.x, y: npc.y };
        }
      }
      for (const f of room.furniture) {
        if (!f.interactId) continue;
        const fx = f.x + f.w / 2;
        const fy = f.y + f.h / 2;
        const dist = Math.hypot(this.player.x - fx, this.player.y - fy);
        if (dist < 1.55 && dist < bestDist) {
          bestDist = dist;
          found = { kind: 'furniture', obj: f, label: f.interactLabel, x: fx, y: fy };
        }
      }

      const prevId = this.nearbyInteract ? (this.nearbyInteract.obj.id || this.nearbyInteract.obj.interactId) : null;
      const nextId = found ? (found.obj.id || found.obj.interactId) : null;
      this.nearbyInteract = found;
      if (prevId !== nextId && this.callbacks.onNearbyChange) {
        this.callbacks.onNearbyChange(found);
      }
    }

    render() {
      const ctx = this.ctx;
      const room = this.rooms[this.currentRoomId];
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

      drawFloorAndWalls(ctx, room, this.tick);

      // Door sign labels
      room.doors.forEach(d => {
        ctx.save();
        ctx.font = 'bold 9px "Nunito", "Noto Sans Thai", sans-serif';
        ctx.textAlign = 'center';
        const lx = d.x * TILE + TILE / 2;
        let ly = d.y * TILE + 15;
        if (d.y === 0) ly = 44;
        else if (d.y === ROWS - 1) ly = CANVAS_H - 18;
        else if (d.x === 0) { ctx.textAlign = 'left'; ly = d.y * TILE + 20; }
        else if (d.x === COLS - 1) { ctx.textAlign = 'right'; ly = d.y * TILE + 20; }

        const textW = ctx.measureText(d.label).width + 10;
        const rx = ctx.textAlign === 'center' ? lx - textW / 2 : (ctx.textAlign === 'left' ? 14 : CANVAS_W - 14 - textW);
        ctx.fillStyle = 'rgba(255, 252, 247, 0.92)';
        ctx.fillRect(rx, ly - 10, textW, 13);
        ctx.strokeStyle = PALETTE.outline;
        ctx.lineWidth = 1;
        ctx.strokeRect(rx + 0.5, ly - 9.5, textW - 1, 12);
        ctx.fillStyle = PALETTE.outline;
        ctx.fillText(d.label, ctx.textAlign === 'center' ? lx : (ctx.textAlign === 'left' ? 19 : CANVAS_W - 19), ly);
        ctx.restore();
      });

      // Draw furniture
      room.furniture.forEach(f => drawFurniture(ctx, f, this.tick, this.reducedMotion));

      // Depth-sort characters (NPCs + Player) by Y coordinate
      const actors = [
        ...room.npcs.map(n => ({
          y: n.y,
          draw: () => {
            const badge = this.callbacks.getNpcBadge ? this.callbacks.getNpcBadge(n) : null;
            drawCharacter(ctx, {
              x: n.x,
              y: n.y,
              dir: n.dir,
              frame: 0,
              kind: n.sprite,
              badge,
              tick: this.tick,
              reducedMotion: this.reducedMotion
            });
          }
        })),
        {
          y: this.player.y,
          draw: () => {
            drawCharacter(ctx, {
              x: this.player.x,
              y: this.player.y,
              dir: this.player.dir,
              frame: this.player.frame,
              kind: 'player',
              custom: this.player.custom,
              tick: this.tick,
              reducedMotion: this.reducedMotion
            });
          }
        }
      ];
      actors.sort((a, b) => a.y - b.y);
      actors.forEach(a => a.draw());

      // Floating interaction prompt bubble
      if (this.nearbyInteract && !this.paused) {
        const px = Math.max(85, Math.min(CANVAS_W - 85, this.nearbyInteract.x * TILE));
        const py = Math.max(30, this.nearbyInteract.y * TILE - 34);
        const text = `[E] ${this.nearbyInteract.label}`;
        ctx.save();
        ctx.font = 'bold 10px "Nunito", "Noto Sans Thai", sans-serif';
        const tw = ctx.measureText(text).width + 16;
        outlinedBox(ctx, px - tw / 2, py - 12, tw, 18, '#fffcf7', PALETTE.outline);
        ctx.fillStyle = PALETTE.outline;
        ctx.textAlign = 'center';
        ctx.fillText(text, px, py);
        ctx.restore();
      }

      // Fade transition overlay
      if (this.fadeAlpha > 0) {
        ctx.fillStyle = `rgba(73, 56, 45, ${this.fadeAlpha})`;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      }
    }
  }

  window.OBGYNQuestWorld = {
    HospitalWorld,
    CANVAS_W,
    CANVAS_H
  };
})();
