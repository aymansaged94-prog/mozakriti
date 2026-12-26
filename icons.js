const P = {
 home:'M3 11 12 3l9 8M5 10v10h5v-6h4v6h5V10', book:'M12 6C10 4 6 4 3 5v14c3-1 7-1 9 1 2-2 6-2 9-1V5c-3-1-7-1-9 1zM12 6v14',
 globe:'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', spark:'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 16v5M16.500 18.500h5',
 user:'M12 4a4 4 0 100 8 4 4 0 000-8zM4 21c1-4 4-6 8-6s7 2 8 6', play:'M7 4l13 8-13 8z', pause:'M8 5v14M16 5v14', cam:'M3 7h4l2-3h6l2 3h4v13H3zM12 10a3.500 3.500 0 100 7 3.500 3.500 0 000-7z',
 video:'M3 6h13v12H3zM16 10l5-3v10l-5-3', x:'M6 6l12 12M18 6L6 18', pen:'M4 20l1-5L16 4l4 4L9 19zM14 6l4 4', hl:'M9 15l-3 3v2h5l2-2M9 15l8-11 4 4-8 10zM3 22h18',
 eraser:'M8 20l-5-5L14 4l7 7-9 9zM8 9l7 7M8 20h13', lasso:'M12 4c5 0 9 2.500 9 6s-4 6-9 6-9-2.500-9-6 4-6 9-6zM7 15c-2 1-2 4 1 4 2 0 2 2 1 3',
 shapes:'M4 4h8v8H4zM16 11a5 5 0 100 10 5 5 0 000-10z', text:'M5 6V4h14v2M12 4v16M9 20h6', hand:'M8 13V5a1.500 1.500 0 013 0v6V4a1.500 1.500 0 013 0v7V6a1.500 1.500 0 013 0v9c0 4-2 6-6 6-3 0-4-1-7-6l-1-3c1-1 3 0 5 3',
 undo:'M9 7L4 12l5 5M4 12h10a6 6 0 016 6', redo:'M15 7l5 5-5 5M20 12H10a6 6 0 00-6 6', back:'M9 5l7 7-7 7', next:'M15 5l-7 7 7 7', plus:'M12 5v14M5 12h14', minus:'M5 12h14',
 trash:'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14', full:'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', list:'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
 line:'M5 19L19 5', arrow:'M5 19L19 5M9 5h10v10', rect:'M4 6h16v12H4z', oval:'M12 5c5 0 9 3 9 7s-4 7-9 7-9-3-9-7 4-7 9-7z', paper:'M5 3h14v18H5zM8 8h8M8 12h8M8 16h5', check:'M5 13l4 4L19 7' };
export const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]}"/></svg>`;
