'use client';
import { useEffect } from 'react';
import { assetBase } from '../src/asset-base.js';

export default function LegacyLink() {
  useEffect(()=>{
    if (new URLSearchParams(location.search).has('exhibit')) location.replace(assetBase+'studio/'+location.search+location.hash);
  },[]);
  return null;
}
