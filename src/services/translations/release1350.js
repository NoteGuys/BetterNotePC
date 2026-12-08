// Release 1.3.5.0: four improvements followed by three fixes in Updates & Version.
const notes = {
  en: [
    'Configure supported pen side buttons for Undo, Redo, or switching tools.',
    'Choose a Surface Pen model or leave it unspecified. Test what your pen sends and follow the illustrated setup guide.',
    'Pull up at the end in vertical mode or left in horizontal mode to duplicate the final page. The page follows the drag before you release.',
    'Writing saves in the background, with less data copied when page media is unchanged.',
    'Improved pen taps on the color palette and custom color controls.',
    'BetterNote keeps mouse right-click available when a pen shortcut is configured.',
    'The pen setup guide opens centered over Settings.'
  ],
  th: [
    'ตั้งปุ่มข้างปากกาที่รองรับให้ย้อนกลับ ทำซ้ำ หรือสลับเครื่องมือได้',
    'เลือกรุ่น Surface Pen หรือใช้แบบไม่ระบุรุ่น แล้วทดสอบสัญญาณปุ่มพร้อมดูคู่มือแบบมีภาพ',
    'ลากขึ้นที่ท้ายหน้าสุดท้ายในแนวตั้ง หรือลากไปทางซ้ายในแนวนอนเพื่อคัดลอกหน้า หน้ากระดาษจะขยับตามขณะลาก',
    'บันทึกลายเส้นเบื้องหลังและลดการคัดลอกข้อมูลเมื่อรูปหรือ PDF ในหน้ายังเหมือนเดิม',
    'ปรับการแตะจานสีและตัวเลือกสีแบบกำหนดเองด้วยปากกา',
    'คลิกขวาด้วยเมาส์ได้ตามเดิมเมื่อตั้งปุ่มลัดปากกา',
    'คู่มือตั้งค่าปากกาเปิดตรงกลางหน้าต่างตั้งค่า'
  ],
  zh: [
    '将受支持的触控笔侧键设为撤销、重做或切换工具。',
    '选择 Surface 触控笔型号或保留未指定，测试按键信号并查看图示指南。',
    '在最后一页末端，纵向模式向上拖，横向模式向左拖，即可复制该页。松开前页面会随拖动移动。',
    '笔迹在后台保存，页面媒体未更改时减少数据复制。',
    '改善触控笔点按调色板和自定义颜色控件的体验。',
    '设置触控笔快捷键后，鼠标右键仍可正常使用。',
    '触控笔设置指南居中显示。'
  ],
  ru: [
    'Назначьте поддерживаемым боковым кнопкам пера отмену, повтор или переключение инструментов.',
    'Выберите модель Surface Pen или оставьте её неопределённой. Проверьте сигналы кнопок и откройте руководство с иллюстрациями.',
    'Чтобы скопировать последнюю страницу, потяните её вверх в вертикальном режиме или влево в горизонтальном. Страница движется до отпускания.',
    'Рукописные заметки сохраняются в фоне. Если изображения и PDF не изменились, копируется меньше данных.',
    'Улучшено нажатие пером на палитру и элементы выбора цвета.',
    'Настройка кнопок пера сохраняет обычную работу правой кнопки мыши.',
    'Руководство по настройке пера открывается по центру окна настроек.'
  ],
  ar: [
    'عيّن لأزرار القلم الجانبية المدعومة أوامر التراجع أو الإعادة أو تبديل الأدوات.',
    'اختر طراز قلم Surface أو اتركه دون تحديد. اختبر إشارات الأزرار واستعن بالدليل المصوّر.',
    'اسحب الصفحة الأخيرة إلى الأعلى في الوضع الرأسي أو إلى اليسار في الوضع الأفقي لتكرارها. تتحرك الصفحة مع السحب قبل الإفلات.',
    'تُحفظ الكتابة في الخلفية مع نسخ بيانات أقل عندما تبقى وسائط الصفحة كما هي.',
    'تحسّن النقر بالقلم على لوحة الألوان وعناصر اختيار اللون المخصص.',
    'يبقى النقر بزر الفأرة الأيمن متاحًا عند ضبط اختصار للقلم.',
    'يفتح دليل إعداد القلم في وسط نافذة الإعدادات.'
  ],
  es: [
    'Configura los botones laterales compatibles para deshacer, rehacer o cambiar de herramienta.',
    'Elige un modelo de Surface Pen o déjalo sin especificar. Prueba las señales del lápiz y consulta la guía ilustrada.',
    'En la última página, arrastra hacia arriba en modo vertical o hacia la izquierda en modo horizontal para duplicarla. La página se mueve antes de soltar.',
    'La escritura se guarda en segundo plano y se copian menos datos si los elementos multimedia no han cambiado.',
    'Se ha mejorado el toque con el lápiz en la paleta y los controles de color personalizado.',
    'El clic derecho del ratón sigue disponible al configurar un atajo del lápiz.',
    'La guía de configuración del lápiz se abre centrada sobre Ajustes.'
  ],
  de: [
    'Belege unterstützte Seitentasten mit Rückgängig, Wiederholen oder einem Werkzeugwechsel.',
    'Wähle ein Surface-Pen-Modell oder lass es offen. Teste die Tastensignale und sieh dir die bebilderte Anleitung an.',
    'Ziehe die letzte Seite vertikal nach oben oder horizontal nach links, um sie zu duplizieren. Die Seite folgt der Bewegung bis zum Loslassen.',
    'Handschrift wird im Hintergrund gespeichert. Bei unveränderten Medien werden weniger Daten kopiert.',
    'Das Antippen der Farbpalette und der benutzerdefinierten Farbauswahl mit dem Stift wurde verbessert.',
    'Der Rechtsklick mit der Maus bleibt bei eingerichteten Stifttasten verfügbar.',
    'Die Stiftanleitung öffnet sich mittig über den Einstellungen.'
  ]
};

export const release1350 = Object.fromEntries(Object.entries(notes).map(([code, lines]) => [code,
  Object.fromEntries(lines.map((text, index) => [index < 4 ? `updateChangelog${index + 1}` : `updateFix${index - 3}`, text]))
]));
