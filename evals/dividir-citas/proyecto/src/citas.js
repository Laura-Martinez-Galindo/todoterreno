const citas = [{ id: 1, persona: 'ana', telefono: '3001112233', mascota: 'Kira', historia: 'Vacunas al día', hora: '2026-03-10T15:00:00Z', estado: 'activa' }];
export const cupos = new Map([['2026-03-10T15:00:00Z', 0]]);
export const listarCitas = (persona) => citas.filter((cita) => cita.persona === persona).map(({ id, mascota, hora, estado }) => ({ id, mascota, hora, estado }));
