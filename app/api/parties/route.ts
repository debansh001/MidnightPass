import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { contractAddress, name, description } = body;

    if (!contractAddress || !name) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const party = await prisma.party.create({
      data: {
        contractAddress,
        name,
        description,
      },
    });

    return NextResponse.json(party);
  } catch (error) {
    console.error('Error creating party:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const contractAddress = searchParams.get('contractAddress');

    if (contractAddress) {
      const party = await prisma.party.findUnique({
        where: { contractAddress },
        include: { rsvps: true },
      });
      return NextResponse.json(party);
    }

    const parties = await prisma.party.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(parties);
  } catch (error) {
    console.error('Error fetching parties:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
