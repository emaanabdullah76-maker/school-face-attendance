import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { APP_CONFIG } from '../config/appConfig';
import { AttendanceStatus, StudentRecord } from '../types/attendance';

function getStatusDisplay(status: AttendanceStatus): {
  label: string;
  fillRgb: [number, number, number];
  textRgb: [number, number, number];
  rowTintRgb: [number, number, number];
} {
  switch (status) {
    case 'present':
      return {
        label: 'Present',
        fillRgb: [220, 252, 231],
        textRgb: [21, 128, 61],
        rowTintRgb: [247, 254, 250],
      };
    case 'no_afternoon':
      return {
        label: 'No Afternoon Scan',
        fillRgb: [254, 243, 199],
        textRgb: [180, 83, 9],
        rowTintRgb: [255, 252, 240],
      };
    case 'no_morning':
      return {
        label: 'No Morning Scan',
        fillRgb: [255, 237, 213],
        textRgb: [194, 65, 12],
        rowTintRgb: [255, 248, 242],
      };
    case 'absent':
    default:
      return {
        label: 'Absent',
        fillRgb: [254, 226, 226],
        textRgb: [185, 28, 28],
        rowTintRgb: [255, 245, 245],
      };
  }
}

export function downloadDailyAttendancePdf(
  students: StudentRecord[],
  reportDate: Date = new Date(),
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 36;
  const contentWidth = pageWidth - margin * 2;

  const presentCount = students.filter((s) => s.status === 'present').length;
  const noAfternoonCount = students.filter((s) => s.status === 'no_afternoon').length;
  const noMorningCount = students.filter((s) => s.status === 'no_morning').length;
  const absentStudents = students.filter((s) => s.status === 'absent');
  const absentCount = absentStudents.length;

  const formattedDate = reportDate.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const generatedTime = reportDate.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });

  // Colored Header Banner
  doc.setFillColor(30, 58, 138); // Deep navy blue
  doc.rect(0, 0, pageWidth, 88, 'F');

  doc.setFillColor(37, 99, 235); // Accent strip
  doc.rect(0, 84, pageWidth, 4, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(APP_CONFIG.schoolName, margin, 36);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.text('Daily Gate Attendance Report', margin, 56);
  doc.setFontSize(9.5);
  doc.setTextColor(219, 234, 254);
  doc.text(`${formattedDate}  |  Generated at ${generatedTime}`, margin, 72);

  // Summary KPI Cards Strip
  const summaryBoxes: Array<{
    title: string;
    value: string;
    bg: [number, number, number];
    fg: [number, number, number];
    border: [number, number, number];
  }> = [
    {
      title: 'TOTAL',
      value: String(students.length),
      bg: [241, 245, 249],
      fg: [15, 23, 42],
      border: [203, 213, 225],
    },
    {
      title: 'PRESENT',
      value: String(presentCount),
      bg: [220, 252, 231],
      fg: [21, 128, 61],
      border: [134, 239, 172],
    },
    {
      title: 'NO AFTERNOON',
      value: String(noAfternoonCount),
      bg: [254, 243, 199],
      fg: [180, 83, 9],
      border: [252, 211, 77],
    },
    {
      title: 'NO MORNING',
      value: String(noMorningCount),
      bg: [255, 237, 213],
      fg: [194, 65, 12],
      border: [253, 186, 116],
    },
    {
      title: 'ABSENT',
      value: String(absentCount),
      bg: [254, 226, 226],
      fg: [185, 28, 28],
      border: [252, 165, 165],
    },
  ];

  const boxGap = 8;
  const boxWidth = (contentWidth - boxGap * (summaryBoxes.length - 1)) / summaryBoxes.length;
  const boxTop = 104;
  const boxHeight = 46;

  summaryBoxes.forEach((box, idx) => {
    const x = margin + idx * (boxWidth + boxGap);
    doc.setFillColor(...box.bg);
    doc.setDrawColor(...box.border);
    doc.setLineWidth(0.75);
    doc.roundedRect(x, boxTop, boxWidth, boxHeight, 5, 5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...box.fg);
    doc.text(box.title, x + boxWidth / 2, boxTop + 16, { align: 'center' });

    doc.setFontSize(15);
    doc.text(box.value, x + boxWidth / 2, boxTop + 36, { align: 'center' });
  });

  // Section 1: Complete Today's Attendance Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text("All Students — Today's Gate Activity", margin, 174);

  const tableRows = students.map((student, idx) => {
    const statusInfo = getStatusDisplay(student.status);
    return [
      String(idx + 1),
      student.studentCode,
      student.name,
      student.rawGradeLabel || `${student.grade} · ${student.section}`,
      student.checkInTime ?? '—',
      student.checkOutTime ?? '—',
      statusInfo.label,
    ];
  });

  autoTable(doc, {
    startY: 184,
    margin: { left: margin, right: margin },
    head: [['#', 'ID', 'Student Name', 'Grade / Class', 'Morning In', 'Afternoon Out', 'Status']],
    body:
      tableRows.length > 0
        ? tableRows
        : [['—', '—', 'No student records found', '—', '—', '—', '—']],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 9,
      cellPadding: 6,
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
      textColor: [30, 41, 59],
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    columnStyles: {
      0: { cellWidth: 26, halign: 'center' },
      1: { cellWidth: 74 },
      4: { cellWidth: 64, halign: 'center' },
      5: { cellWidth: 70, halign: 'center' },
      6: { cellWidth: 96, halign: 'center', fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.section !== 'body' || students.length === 0) return;
      const student = students[data.row.index];
      if (!student) return;
      const info = getStatusDisplay(student.status);

      if (data.column.index === 6) {
        data.cell.styles.fillColor = info.fillRgb;
        data.cell.styles.textColor = info.textRgb;
      } else {
        data.cell.styles.fillColor = info.rowTintRgb;
      }
    },
  });

  const lastTableY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 220;

  // Section 2: Dedicated Red-Accented Absent Students Section
  const pageHeight = doc.internal.pageSize.getHeight();
  let absentStartY = lastTableY + 26;
  if (absentStartY > pageHeight - 130) {
    doc.addPage();
    absentStartY = 44;
  }

  doc.setFillColor(185, 28, 28);
  doc.roundedRect(margin, absentStartY, contentWidth, 26, 4, 4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(255, 255, 255);
  doc.text(`Absent Students (${absentCount})`, margin + 10, absentStartY + 17);

  if (absentStudents.length === 0) {
    doc.setFillColor(240, 253, 244);
    doc.setDrawColor(187, 247, 208);
    doc.roundedRect(margin, absentStartY + 34, contentWidth, 34, 4, 4, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(21, 128, 61);
    doc.text(
      '100% Gate Activity — No absent students recorded for this report.',
      margin + 12,
      absentStartY + 55,
    );
  } else {
    autoTable(doc, {
      startY: absentStartY + 32,
      margin: { left: margin, right: margin },
      head: [['#', 'Student ID', 'Student Name', 'Grade / Class', 'Notes']],
      body: absentStudents.map((stu, i) => [
        String(i + 1),
        stu.studentCode,
        stu.name,
        stu.rawGradeLabel || `${stu.grade} · ${stu.section}`,
        'No Morning or Afternoon gate scan today',
      ]),
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 9,
        cellPadding: 6,
        lineColor: [254, 202, 202],
        lineWidth: 0.6,
        textColor: [127, 29, 29],
        fillColor: [254, 242, 242],
      },
      headStyles: {
        fillColor: [220, 38, 38],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8.5,
      },
      columnStyles: {
        0: { cellWidth: 26, halign: 'center' },
        1: { cellWidth: 82 },
      },
    });
  }

  const dateSlug = reportDate.toISOString().slice(0, 10);
  doc.save(`emaan-high-school-attendance-${dateSlug}.pdf`);
}
