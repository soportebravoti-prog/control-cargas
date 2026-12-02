import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: 'Falta configurar GEMINI_API_KEY en el servidor.' },
        { status: 500 }
      );
    }

    const body = await req.json();
    const imagenBase64: string = body?.imagenBase64 || '';

    if (!imagenBase64) {
      return NextResponse.json(
        { error: 'No se recibió ninguna imagen del ticket.' },
        { status: 400 }
      );
    }

    let mimeType = 'image/jpeg';
    let dataLimpia = imagenBase64;
    const match = imagenBase64.match(
      /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/
    );
    if (match) {
      mimeType = match[1];
      dataLimpia = match[2];
    }

    const prompt = `Analiza esta foto de un ticket de carga de gasolina en México.
Extrae únicamente:
1. "litros": cantidad total de litros cargados (número decimal, ejemplo: 35.42).
2. "monto": importe total pagado en pesos mexicanos MXN (número decimal, ejemplo: 850.50).

Si alguno de los dos datos no es legible o no aparece en el ticket, devuelve null en ese campo.`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inline_data: {
                    mime_type: mimeType,
                    data: dataLimpia,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                litros: { type: 'NUMBER', nullable: true },
                monto: { type: 'NUMBER', nullable: true },
              },
              required: ['litros', 'monto'],
            },
          },
        }),
      }
    );

    if (!response.ok) {
      const detalle = await response.text();
      return NextResponse.json(
        { error: 'Error al consultar el servicio de lectura IA.', detalle },
        { status: 502 }
      );
    }

    const resultado = await response.json();
    const textoJson =
      resultado?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const datos = JSON.parse(textoJson);

    return NextResponse.json({
      litros: typeof datos.litros === 'number' ? datos.litros : null,
      monto: typeof datos.monto === 'number' ? datos.monto : null,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Error interno al procesar el ticket.',
      },
      { status: 500 }
    );
  }
}