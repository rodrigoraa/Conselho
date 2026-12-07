const preferredScrollBehavior=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
document.querySelectorAll('[data-confirm]').forEach(el=>el.addEventListener('click',e=>{if(!confirm(el.dataset.confirm))e.preventDefault()}));
document.querySelectorAll('form[action^="/apc/admin/eventos"]').forEach(form=>{
  const date=form.querySelector('input[name="data"]');
  const reference=form.querySelector('select[name="dia_grade_referencia"]');
  if(!date||!reference)return;
  const warning=document.createElement('small');warning.className='helper';warning.setAttribute('role','alert');warning.textContent='Este evento ocorre no fim de semana. Selecione qual horário semanal deverá ser usado para definir os professores obrigados.';reference.after(warning);
  const refresh=()=>{const weekday=date.value?new Date(`${date.value}T12:00:00Z`).getUTCDay():-1;const weekend=weekday===0||weekday===6;warning.hidden=!weekend;reference.required=weekend;};
  date.addEventListener('change',refresh);refresh();
});

// Reapply only values returned by the server for this user's failed form.
document.addEventListener('DOMContentLoaded',()=>{
  const summary=document.querySelector('[data-form-recovery]');
  if(!summary)return;
  let recovery;try{recovery=JSON.parse(summary.dataset.formRecovery)}catch{return}
  const pathOf=value=>{try{return new URL(value,location.origin).pathname}catch{return''}};
  const form=[...document.forms].find(form=>pathOf(form.action)===recovery.action||[...form.querySelectorAll('[formaction]')].some(button=>pathOf(button.formAction)===recovery.action));
  if(!form){summary.focus();return}
  const values=recovery.values||{};
  const valueFor=name=>{
    const parts=name.replace(/\]/g,'').split('[');let value=values;
    for(const part of parts){if(part==='')continue;if(value===null||typeof value!=='object'||!Object.prototype.hasOwnProperty.call(value,part))return undefined;value=value[part]}
    return value;
  };
  for(let parent=form.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;
  const controls=[...form.elements].filter(control=>control.name&&!['hidden','file','submit','button','reset'].includes(control.type));
  controls.forEach(control=>{
    // Earlier selects can enable later controls (event -> stage -> series -> class).
    if(control.disabled||control.readOnly)return;
    const value=valueFor(control.name);
    if(control.type==='checkbox'||control.type==='radio')control.checked=Array.isArray(value)?value.map(String).includes(control.value):value!==undefined&&String(value)===control.value;
    else if(value!==undefined){
      if(control instanceof HTMLSelectElement&&control.multiple)[...control.options].forEach(option=>option.selected=Array.isArray(value)&&value.map(String).includes(option.value));
      else if(!Array.isArray(value)&&value!==null&&typeof value!=='object')control.value=String(value);
    }
    control.dispatchEvent(new Event('input',{bubbles:true}));
    control.dispatchEvent(new Event('change',{bubbles:true}));
  });
  form.dataset.formRecovered='1';
  const recoveredDialog=form.closest('dialog');
  let dialogError=null;
  if(recoveredDialog){
    dialogError=document.createElement('p');dialogError.className='error';dialogError.id=recoveredDialog.id+'-error';dialogError.setAttribute('role','alert');dialogError.tabIndex=-1;dialogError.textContent=recovery.message;form.prepend(dialogError);
    if(!recoveredDialog.open)recoveredDialog.showModal();
  }
  const field=controls.find(control=>control.name===recovery.field)||null;
  if(field){field.setAttribute('aria-invalid','true');const descriptions=new Set((field.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean));descriptions.add(dialogError?.id||summary.id);field.setAttribute('aria-describedby',[...descriptions].join(' '))}
  const focus=field||dialogError||summary;
  const focusForm=()=>{focus.focus({preventScroll:true});focus.scrollIntoView({block:'center'})};
  // Let the browser finish its initial fragment navigation before moving focus.
  if(document.readyState==='complete')requestAnimationFrame(focusForm);
  else window.addEventListener('load',()=>requestAnimationFrame(focusForm),{once:true});
},{once:true});
document.querySelectorAll('[data-print-page]').forEach(button=>button.addEventListener('click',()=>window.print()));

const printMarginsDialog=document.querySelector('[data-print-margins-dialog]');
if(printMarginsDialog){
  const printLayout=document.querySelector('.council-print-layout');
  const form=printMarginsDialog.querySelector('form');
  const fields=[...form.querySelectorAll('input[type="number"]')];
  document.querySelector('[data-open-print-margins]').addEventListener('click',()=>{
    for(const field of fields){
      const margin=printLayout.style.getPropertyValue(`--print-margin-${field.name}`);
      field.value=margin?parseFloat(margin):field.defaultValue;
    }
    printMarginsDialog.showModal();
  });
  form.querySelector('button[value="cancel"]').addEventListener('click',()=>printMarginsDialog.close());
  form.addEventListener('submit',()=>{
    for(const field of fields){
      printLayout.style.setProperty(`--print-margin-${field.name}`,`${field.valueAsNumber}cm`);
    }
  });
}

const footerLinesForm=document.querySelector('[data-footer-lines-form]');
if(footerLinesForm){
  const list=footerLinesForm.querySelector('[data-footer-lines-list]');
  const template=footerLinesForm.querySelector('[data-footer-line-template]');
  const addButton=footerLinesForm.querySelector('[data-add-footer-line]');
  const countOutput=footerLinesForm.querySelector('[data-footer-lines-count]');
  let dirty=false,submitting=false;
  const rows=()=>[...list.querySelectorAll('[data-footer-line-row]')];
  const refresh=()=>{
    const current=rows();
    current.forEach((row,index)=>{row.querySelector('[data-footer-line-number]').textContent=`Linha ${index+1}`;row.querySelector('[data-remove-footer-line]').setAttribute('aria-label',`Remover linha ${index+1}`)});
    addButton.disabled=current.length>=30;
    countOutput.textContent=`${current.length} ${current.length===1?'linha':'linhas'}. Salve para atualizar a visualização e a impressão.`;
  };
  addButton.addEventListener('click',()=>{if(rows().length>=30)return;const fragment=template.content.cloneNode(true);const row=fragment.querySelector('[data-footer-line-row]');list.append(fragment);dirty=true;refresh();row.querySelector('input').focus()});
  list.addEventListener('click',event=>{const button=event.target.closest('[data-remove-footer-line]');if(!button)return;const row=button.closest('[data-footer-line-row]');const next=row.nextElementSibling||row.previousElementSibling;row.remove();dirty=true;refresh();(next?.querySelector('input')||addButton).focus()});
  footerLinesForm.addEventListener('input',()=>{dirty=true});
  footerLinesForm.addEventListener('submit',()=>{submitting=true});
  window.addEventListener('beforeunload',event=>{if(dirty&&!submitting){event.preventDefault();event.returnValue=''}});
  refresh();
}

const menuButton=document.querySelector('.menu-toggle');
const mainNav=document.querySelector('#main-nav');
const menuLabel=menuButton?.querySelector('[data-menu-label]');
const appHeader=document.querySelector('.app-header');
if(appHeader){
  const updateHeaderHeight=()=>document.documentElement.style.setProperty('--app-header-height',`${Math.ceil(appHeader.getBoundingClientRect().height)}px`);
  updateHeaderHeight();
  if(typeof ResizeObserver!=='undefined')new ResizeObserver(updateHeaderHeight).observe(appHeader);
  window.addEventListener('resize',updateHeaderHeight);
}
const setMenuOpen=open=>{menuButton?.setAttribute('aria-expanded',String(open));mainNav?.classList.toggle('open',open);if(menuLabel)menuLabel.textContent=open?'Fechar':'Menu'};
menuButton?.addEventListener('click',()=>setMenuOpen(menuButton.getAttribute('aria-expanded')!=='true'));
mainNav?.querySelectorAll('a').forEach(link=>link.addEventListener('click',()=>setMenuOpen(false)));
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&menuButton?.getAttribute('aria-expanded')==='true'){setMenuOpen(false);menuButton.focus()}});

const apcDocxMime='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const apcDocxPreviews=new Map();
document.querySelectorAll('[data-apc-docx-preview]').forEach(container=>{
  const status=container.querySelector('[data-apc-docx-status]');
  const template=container.querySelector('[data-apc-docx-template]');
  let frame=null,listener=null,timer=null,abort=null,generation=0;
  const stop=()=>{if(listener)window.removeEventListener('message',listener);listener=null;clearTimeout(timer);timer=null;abort?.abort();abort=null};
  const reset=()=>{generation++;stop();frame?.remove();frame=null;if(status){status.hidden=false;status.textContent='Carregando a pré-visualização do documento…'}container.removeAttribute('aria-busy')};
  const render=loadBuffer=>{
    reset();const current=generation;abort=new AbortController();const signal=abort.signal;
    const fail=()=>{if(current!==generation)return;stop();frame?.remove();frame=null;container.removeAttribute('aria-busy');if(status){status.hidden=false;status.textContent='Não foi possível gerar a prévia deste DOCX. Abra o arquivo original em um aplicativo compatível.'}};
    frame=template?.content.querySelector('iframe')?.cloneNode(true);if(!frame){fail();return}
    container.setAttribute('aria-busy','true');let sent=false;
    listener=async event=>{
      // The sandbox has an opaque origin; only messages from this frame are accepted.
      if(event.source!==frame?.contentWindow||event.origin!=='null'||event.data?.type!=='apc-docx-preview')return;
      if(event.data.state==='ready'&&!sent){
        sent=true;
        try{const buffer=await loadBuffer(signal);if(current!==generation||signal.aborted)return;frame.contentWindow.postMessage({type:'apc-docx-render',buffer},'*',[buffer])}catch{fail()}
      }else if(event.data.state==='rendered'&&sent){stop();container.removeAttribute('aria-busy');if(status)status.hidden=true}
      else if(event.data.state==='error')fail();
    };
    window.addEventListener('message',listener);timer=setTimeout(fail,45000);status?.after(frame);
  };
  apcDocxPreviews.set(container,{render,reset});
  window.addEventListener('pagehide',event=>{if(!event.persisted)reset()});
  const source=container.dataset.docxSource;
  if(source)render(async signal=>{
    if(!/^\/apc\/envios\/\d+\/conteudo$/.test(source))throw new Error('Origem inválida.');
    const response=await fetch(source,{credentials:'same-origin',cache:'no-store',signal});
    if(!response.ok||response.headers.get('Content-Type')?.split(';')[0]!==apcDocxMime)throw new Error('Arquivo indisponível.');
    return response.arrayBuffer();
  });
});

const apcSubmission=document.querySelector('[data-apc-submission]');
if(apcSubmission){
  const eventField=apcSubmission.querySelector('[data-submission-event]');
  const stage=apcSubmission.querySelector('[data-submission-stage]');
  const year=apcSubmission.querySelector('[data-submission-year]');
  const classField=apcSubmission.querySelector('[data-submission-class]');
  const classesHelp=apcSubmission.querySelector('[data-submission-classes]');
  const fileField=apcSubmission.querySelector('[data-apc-file-input]');
  const review=apcSubmission.querySelector('[data-apc-upload-review]');
  const previewPdf=apcSubmission.querySelector('[data-apc-preview-pdf]');
  const previewPdfMobile=apcSubmission.querySelector('[data-apc-preview-pdf-mobile]');
  const openPdf=apcSubmission.querySelector('[data-apc-open-pdf]');
  const previewImage=apcSubmission.querySelector('[data-apc-preview-image]');
  const previewDocx=apcSubmission.querySelector('[data-apc-docx-preview]');
  const previewUnavailable=apcSubmission.querySelector('[data-apc-preview-unavailable]');
  const confirmSubmit=apcSubmission.querySelector('[data-apc-confirm-submit]');
  let previewUrl='';
  const selectedText=field=>field?.selectedOptions[0]?.value?field.selectedOptions[0].textContent.trim():'—';
  const formatFileSize=bytes=>bytes<1024?`${bytes} bytes`:bytes<1048576?`${(bytes/1024).toLocaleString('pt-BR',{maximumFractionDigits:1})} KB`:`${(bytes/1048576).toLocaleString('pt-BR',{maximumFractionDigits:1})} MB`;
  const refreshReviewContext=()=>{
    const eventCopy=apcSubmission.querySelector('[data-apc-review-event]');
    const classCopy=apcSubmission.querySelector('[data-apc-review-class]');
    if(eventCopy)eventCopy.textContent=selectedText(eventField);
    if(classCopy)classCopy.textContent=selectedText(classField);
  };
  const clearPreviewUrl=()=>{if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=''}};
  const resetFilePreview=()=>{
    clearPreviewUrl();
    if(previewPdf){previewPdf.hidden=true;previewPdf.removeAttribute('src')}
    if(previewPdfMobile)previewPdfMobile.hidden=true;
    if(openPdf)openPdf.removeAttribute('href');
    if(previewImage){previewImage.hidden=true;previewImage.removeAttribute('src')}
    if(previewDocx){apcDocxPreviews.get(previewDocx)?.reset();previewDocx.hidden=true}
    if(previewUnavailable)previewUnavailable.hidden=true;
    if(review)review.hidden=true;
    if(confirmSubmit)confirmSubmit.disabled=true;
  };
  const showFilePreview=()=>{
    const file=fileField?.files?.[0];resetFilePreview();if(!file)return;
    const nameCopy=apcSubmission.querySelector('[data-apc-review-name]');
    const sizeCopy=apcSubmission.querySelector('[data-apc-review-size]');
    if(nameCopy)nameCopy.textContent=file.name;
    if(sizeCopy)sizeCopy.textContent=`${formatFileSize(file.size)}${file.type?` · ${file.type}`:''}`;
    refreshReviewContext();previewUrl=URL.createObjectURL(file);const lowerName=file.name.toLocaleLowerCase('pt-BR');
    if(file.type==='application/pdf'||lowerName.endsWith('.pdf')){if(previewPdf){previewPdf.src=previewUrl;previewPdf.hidden=false}if(openPdf)openPdf.href=previewUrl;if(previewPdfMobile)previewPdfMobile.hidden=false}
    else if(file.type.startsWith('image/')||/\.(?:jpe?g|png|webp)$/i.test(lowerName)){if(previewImage){previewImage.src=previewUrl;previewImage.alt=`Pré-visualização de ${file.name}`;previewImage.hidden=false}}
    else if(file.type===apcDocxMime||lowerName.endsWith('.docx')){clearPreviewUrl();if(previewDocx){previewDocx.hidden=false;apcDocxPreviews.get(previewDocx)?.render(()=>file.arrayBuffer())}}
    else{clearPreviewUrl();if(previewUnavailable)previewUnavailable.hidden=false}
    if(review)review.hidden=false;if(confirmSubmit)confirmSubmit.disabled=false;review?.scrollIntoView({behavior:preferredScrollBehavior(),block:'nearest'});
  };
  const pendingForEvent=option=>{const eventId=eventField?.value||'';const submitted=(option.dataset.submittedEvents||'').split(',').filter(Boolean);const eligible=(option.dataset.eligibleEvents||'').split(',').filter(Boolean);return!!eventId&&eligible.includes(eventId)&&!submitted.includes(eventId)};
  const pendingClassesFor=(stageValue,yearValue='')=>[...(classField?.querySelectorAll('option[data-stage]')||[])].filter(option=>option.dataset.stage===stageValue&&(!yearValue||option.dataset.year===yearValue)&&pendingForEvent(option));
  const refreshClasses=()=>{
    const eventId=eventField?.value||'';
    const selectedStage=stage?.value||'';
    const selectedYear=year?.value||'';
    let available=0;
    classField?.querySelectorAll('option[data-stage]').forEach(option=>{const visible=option.dataset.stage===selectedStage&&option.dataset.year===selectedYear&&pendingForEvent(option);option.hidden=!visible;option.disabled=!visible;if(visible)available++});
    if(classField){if(classField.selectedOptions[0]?.disabled)classField.value='';classField.disabled=!eventId||!selectedStage||!selectedYear||available===0;}
    if(classesHelp)classesHelp.textContent=!eventId?'Escolha primeiro o evento.':!selectedStage?'Escolha a etapa.':!selectedYear?'Escolha a série.':available?`${available} turma(s) pendente(s) para este evento.`:'Todas as turmas desta série já foram enviadas.';
  };
  const refreshSeries=()=>{
    const eventId=eventField?.value||'';
    const selectedStage=stage?.value||'';
    let available=0;
    year?.querySelectorAll('option[data-stage]').forEach(option=>{const visible=option.dataset.stage===selectedStage&&pendingClassesFor(selectedStage,option.value).length>0;option.hidden=!visible;option.disabled=!visible;if(visible)available++});
    if(year){if(year.selectedOptions[0]?.disabled)year.value='';year.disabled=!eventId||!selectedStage||available===0;}
    refreshClasses();
  };
  const refreshStages=()=>{
    const eventId=eventField?.value||'';
    let available=0;
    stage?.querySelectorAll('[data-submission-stage-option]').forEach(option=>{const hasPending=pendingClassesFor(option.value).length>0;option.hidden=!hasPending;option.disabled=!hasPending;if(hasPending)available++});
    if(stage){if(stage.selectedOptions[0]?.disabled)stage.value='';stage.disabled=!eventId||available===0;}
    refreshSeries();
  };
  eventField?.addEventListener('change',()=>{if(stage)stage.value='';if(year)year.value='';if(classField)classField.value='';refreshStages();refreshReviewContext()});
  stage?.addEventListener('change',()=>{if(year)year.value='';if(classField)classField.value='';refreshSeries();refreshReviewContext()});
  year?.addEventListener('change',()=>{if(classField)classField.value='';refreshClasses();refreshReviewContext()});
  classField?.addEventListener('change',()=>{const selected=classField.selectedOptions[0];if(classesHelp&&selected?.value)classesHelp.textContent=`Turma selecionada: ${selected.textContent}`;refreshReviewContext()});
  fileField?.addEventListener('change',showFilePreview);
  apcSubmission.querySelector('[data-apc-change-file]')?.addEventListener('click',()=>fileField?.click());
  window.addEventListener('pagehide',clearPreviewUrl);
  document.querySelectorAll('[data-choose-apc-event]').forEach(button=>button.addEventListener('click',click=>{click.preventDefault();if(!eventField)return;eventField.value=button.dataset.chooseApcEvent||'';eventField.dispatchEvent(new Event('change'));apcSubmission.scrollIntoView({behavior:preferredScrollBehavior(),block:'start'});eventField.focus()}));
  resetFilePreview();refreshStages();
}

document.querySelectorAll('[data-apc-upload-form]').forEach(form=>form.addEventListener('submit',event=>{
  if(form.dataset.submitting==='1'){event.preventDefault();return}
  form.dataset.submitting='1';form.setAttribute('aria-busy','true');form.querySelectorAll('button[type="submit"],button:not([type])').forEach(button=>{button.disabled=true;button.dataset.originalText=button.textContent||'';button.textContent='Enviando…'});
}));

const apcViewTabs=[...document.querySelectorAll('[data-apc-view-tab]')];
const apcViewPanels=[...document.querySelectorAll('[data-apc-view-panel]')];
if(apcViewTabs.length&&apcViewPanels.length&&!document.querySelector('[data-apc-server-filters]')){
  const apcViewFromHash=()=>location.hash==='#minhas-apcs'?'mine':(location.hash==='#arquivos'?'files':(location.hash==='#acompanhamento'?'tracking':''));
  const defaultApcView=apcViewTabs.find(tab=>tab.classList.contains('active'))?.dataset.apcViewTab||'tracking';
  const activateApcView=(view,updateHash=false)=>{
    const selected=apcViewPanels.some(panel=>panel.dataset.apcViewPanel===view)?view:'tracking';
    apcViewTabs.forEach(tab=>{const active=tab.dataset.apcViewTab===selected;tab.classList.toggle('active',active);tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1});
    apcViewPanels.forEach(panel=>{panel.hidden=panel.dataset.apcViewPanel!==selected});
    if(updateHash)history.replaceState(null,'',selected==='mine'?'#minhas-apcs':(selected==='files'?'#arquivos':'#acompanhamento'));
  };
  apcViewTabs.forEach(tab=>tab.addEventListener('click',()=>activateApcView(tab.dataset.apcViewTab||'tracking',true)));
  apcViewTabs.forEach((tab,index)=>tab.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight'].includes(event.key))return;event.preventDefault();const direction=event.key==='ArrowRight'?1:-1;const target=apcViewTabs[(index+direction+apcViewTabs.length)%apcViewTabs.length];activateApcView(target.dataset.apcViewTab||'tracking',true);target.focus()}));
  activateApcView(apcViewFromHash()||defaultApcView);
  window.addEventListener('hashchange',()=>activateApcView(apcViewFromHash()||defaultApcView));
}

const apcFileCards=[...document.querySelectorAll('[data-apc-file-card]')];
const apcFileGroups=[...document.querySelectorAll('[data-apc-file-group]')];
const apcFileSearch=document.querySelector('[data-apc-file-search]');
const apcFileEvent=document.querySelector('[data-apc-file-event]');
const apcFileStatus=document.querySelector('[data-apc-file-status]');
const apcFileCount=document.querySelector('[data-apc-file-count]');
const apcFileEmpty=document.querySelector('[data-apc-file-empty]');
const filterApcFiles=()=>{
  const term=(apcFileSearch?.value||'').toLocaleLowerCase('pt-BR').trim();
  const eventId=apcFileEvent?.value||'';
  const status=apcFileStatus?.value||'';
  const filtering=term!==''||eventId!==''||status!=='';
  let visible=0;
  apcFileCards.forEach(card=>{const group=card.closest('[data-apc-file-group]');const searchable=`${group?.dataset.professorName||''} ${card.textContent}`.toLocaleLowerCase('pt-BR');const show=(!term||searchable.includes(term))&&(!eventId||card.dataset.eventId===eventId)&&(!status||card.dataset.deliveryStatus===status);card.hidden=!show;if(show)visible++});
  apcFileGroups.forEach(group=>{const groupVisible=[...group.querySelectorAll('[data-apc-file-card]')].filter(card=>!card.hidden).length;group.hidden=groupVisible===0;const groupCount=group.querySelector('[data-apc-file-group-count]');if(groupCount)groupCount.textContent=`${groupVisible} ${groupVisible===1?'arquivo':'arquivos'}`;if(filtering&&groupVisible>0)group.open=true});
  if(apcFileCount)apcFileCount.textContent=String(visible);
  if(apcFileEmpty)apcFileEmpty.hidden=visible!==0;
};
if(!document.querySelector('[data-apc-server-filters]')){
  apcFileSearch?.addEventListener('input',filterApcFiles);
  apcFileEvent?.addEventListener('change',filterApcFiles);
  apcFileStatus?.addEventListener('change',filterApcFiles);
}

document.querySelectorAll('.student-list details').forEach(block=>{const box=block.querySelector('input[type="checkbox"]');const sync=()=>{block.classList.toggle('selected',box.checked);block.querySelectorAll('input:not([type="checkbox"]), textarea').forEach(field=>field.disabled=!box.checked)};box?.addEventListener('change',sync);sync()});

const rows=[...document.querySelectorAll('#reports-table tbody tr')];
const search=document.querySelector('#report-search');
const count=document.querySelector('#report-count');
const filterEmpty=document.querySelector('#filter-empty');
let statusFilter='';
const filterReports=()=>{const term=(search?.value||'').toLocaleLowerCase('pt-BR').trim();let visible=0;rows.forEach(row=>{const show=(!statusFilter||row.dataset.status===statusFilter)&&(!term||row.textContent.toLocaleLowerCase('pt-BR').includes(term));row.hidden=!show;if(show)visible++});if(count)count.textContent=String(visible);if(filterEmpty)filterEmpty.hidden=visible!==0};
search?.addEventListener('input',filterReports);
document.querySelectorAll('[data-status-filter]').forEach(button=>button.addEventListener('click',()=>{const selected=button.getAttribute('aria-pressed')==='true';document.querySelectorAll('[data-status-filter]').forEach(item=>item.setAttribute('aria-pressed','false'));statusFilter=selected?'':button.dataset.statusFilter||'';button.setAttribute('aria-pressed',String(!selected));filterReports();document.querySelector('.work-list')?.scrollIntoView({behavior:preferredScrollBehavior(),block:'start'})}));

const studentSearch=document.querySelector('#student-search');
studentSearch?.addEventListener('input',()=>{const term=studentSearch.value.toLocaleLowerCase('pt-BR').trim();document.querySelectorAll('[data-student-row]').forEach(item=>item.hidden=!!term&&!item.textContent.toLocaleLowerCase('pt-BR').includes(term))});

const syncOtherChoiceFields=()=>document.querySelectorAll('.other-toggle').forEach(toggle=>{const target=document.getElementById(toggle.dataset.otherTarget||'');if(!target)return;const label=target.closest('label');if(label)label.hidden=!toggle.checked;if(!target.readOnly)target.disabled=toggle.disabled||!toggle.checked});
const syncStudentSheet=()=>{let selected=0;document.querySelectorAll('[data-student-row]').forEach(row=>{const checkbox=row.querySelector('input[type="checkbox"]');if(!checkbox)return;row.classList.toggle('selected',checkbox.checked);if(!checkbox.checked)row.classList.remove('incomplete');if(!checkbox.disabled)row.querySelectorAll('.student-field').forEach(field=>{if(!field.readOnly)field.disabled=!checkbox.checked});if(checkbox.checked)selected++});syncOtherChoiceFields();const output=document.querySelector('#selected-student-count');if(output)output.textContent=String(selected)};
const syncClassChoices=()=>{const enabled=document.querySelector('input[name="possui_alunos_rav"]:checked')?.value==='1';document.querySelectorAll('[data-class-choices]').forEach(section=>{const editable=section.dataset.editable==='1';section.classList.toggle('disabled-section',!enabled);section.querySelectorAll('.class-choice-field').forEach(field=>{if(!field.readOnly)field.disabled=!editable||!enabled})});syncOtherChoiceFields()};
document.querySelectorAll('[data-student-row] input[type="checkbox"]').forEach(input=>input.addEventListener('change',syncStudentSheet));syncStudentSheet();
document.querySelectorAll('.other-toggle').forEach(input=>input.addEventListener('change',syncOtherChoiceFields));
document.querySelectorAll('input[name="possui_alunos_rav"]').forEach(radio=>radio.addEventListener('change',()=>{if(radio.checked&&radio.value==='0'){document.querySelectorAll('[data-student-row] input[type="checkbox"]:checked').forEach(input=>{input.checked=false});syncStudentSheet()}syncClassChoices()}));syncClassChoices();

document.querySelectorAll('[data-table-search]').forEach(input=>input.addEventListener('input',()=>{const term=input.value.toLocaleLowerCase('pt-BR').trim();document.querySelectorAll(`${input.dataset.tableSearch} tbody tr`).forEach(row=>row.hidden=!!term&&!row.textContent.toLocaleLowerCase('pt-BR').includes(term))}));

const professorSearch=document.querySelector('#professor-search');
const coordinationFilters=document.querySelector('[data-coordination-filters]');
if(coordinationFilters){
  const period=document.querySelector('#coord-period'),schoolClass=document.querySelector('#coord-class'),status=document.querySelector('#coord-status'),overdue=document.querySelector('#coord-overdue'),visibleCount=document.querySelector('#coord-visible-count');
  const filterCoordination=()=>{const term=(professorSearch?.value||'').toLocaleLowerCase('pt-BR').trim();let cards=0,reports=0;document.querySelectorAll('.professor-card').forEach(card=>{let cardRows=0;card.querySelectorAll('[data-coord-report]').forEach(row=>{const show=(!term||row.textContent.toLocaleLowerCase('pt-BR').includes(term)||card.dataset.professor.includes(term))&&(!period.value||row.dataset.period===period.value)&&(!schoolClass.value||row.dataset.class===schoolClass.value)&&(!status.value||row.dataset.status===status.value)&&(!overdue.checked||row.dataset.overdue==='1');row.hidden=!show;if(show)cardRows++});card.hidden=cardRows===0;if(cardRows){cards++;reports+=cardRows;if(term||period.value||schoolClass.value||status.value||overdue.checked)card.open=true}});const empty=document.querySelector('#professor-empty');if(empty)empty.hidden=cards!==0;if(visibleCount)visibleCount.textContent=String(reports)};
  [professorSearch,period,schoolClass,status].forEach(field=>field?.addEventListener(field===professorSearch?'input':'change',filterCoordination));overdue?.addEventListener('change',filterCoordination);document.querySelector('#coord-clear-filters')?.addEventListener('click',()=>{professorSearch.value='';period.value='';schoolClass.value='';status.value='';overdue.checked=false;filterCoordination()});filterCoordination();
}

document.querySelectorAll('[data-choice-filter]').forEach(input=>input.addEventListener('input',()=>{const term=input.value.toLocaleLowerCase('pt-BR').trim();document.querySelectorAll(`${input.dataset.choiceFilter} .choice-card`).forEach(choice=>choice.hidden=!!term&&!choice.textContent.toLocaleLowerCase('pt-BR').includes(term))}));
const syncSelectionCounts=()=>document.querySelectorAll('[data-selection-count]').forEach(output=>{output.textContent=String(document.querySelectorAll(`${output.dataset.selectionCount} input:checked`).length)});
document.querySelectorAll('.choice-grid input').forEach(input=>input.addEventListener('change',syncSelectionCounts));syncSelectionCounts();
const bindingForm=document.querySelector('#binding-form');
if(bindingForm){
  const preview=bindingForm.querySelector('[data-binding-preview]');
  const refreshBindingPreview=()=>{const classes=[...bindingForm.querySelectorAll('[name="turma_ids[]"]:checked')],shifts=[...bindingForm.querySelectorAll('[name="turnos[]"]:checked')];if(!preview)return;preview.replaceChildren();const total=document.createElement('strong');total.textContent=`Serão solicitados ${classes.length*shifts.length} vínculo(s):`;preview.append(total);const list=document.createElement('ul');classes.forEach(input=>shifts.forEach(shift=>{const item=document.createElement('li');item.textContent=`${input.closest('label').innerText.trim()} · ${shift.value==='MATUTINO'?'Matutino':'Vespertino'}`;list.append(item)}));preview.append(list);if(!classes.length||!shifts.length){const help=document.createElement('p');help.textContent='Selecione ao menos uma turma e um turno para conferir as combinações.';preview.append(help)}};
  bindingForm.addEventListener('change',refreshBindingPreview);refreshBindingPreview();
  bindingForm.addEventListener('submit',event=>{if(!bindingForm.querySelector('[name="turma_ids[]"]:checked')||!bindingForm.querySelector('[name="turnos[]"]:checked')){event.preventDefault();alert('Selecione ao menos uma turma e um turno.')}});
}

document.querySelectorAll('[data-card-search]').forEach(input=>input.addEventListener('input',()=>{const term=input.value.toLocaleLowerCase('pt-BR').trim();let visible=0;document.querySelectorAll(`${input.dataset.cardSearch}>article`).forEach(card=>{const show=!term||card.textContent.toLocaleLowerCase('pt-BR').includes(term);card.hidden=!show;if(show){visible++;if(term)card.querySelector('details.binding-professor-details')?.setAttribute('open','')}});const empty=document.querySelector(input.dataset.emptyTarget||'#users-empty');if(empty)empty.hidden=visible!==0}));
const openAdminModuleFromHash=()=>{const id=window.location.hash.slice(1);if(!id)return;const target=document.getElementById(id);const module=target?.matches('.admin-module')?target:(target?.querySelector('.admin-module')||target?.closest('.admin-module'));if(module){module.open=true;if(target.matches('details'))target.open=true;requestAnimationFrame(()=>target.scrollIntoView({block:'start'}))}};
document.querySelectorAll('.admin-nav a[href^="#"]').forEach(link=>link.addEventListener('click',()=>{const module=document.querySelector(link.getAttribute('href'))?.querySelector('.admin-module');if(module)module.open=true}));
window.addEventListener('hashchange',openAdminModuleFromHash);openAdminModuleFromHash();
document.querySelectorAll('[data-open-panel]').forEach(link=>link.addEventListener('click',event=>{const panel=document.getElementById(link.dataset.openPanel);if(!panel)return;event.preventDefault();panel.closest('.admin-module')?.setAttribute('open','');panel.open=true;history.replaceState(null,'','#'+panel.id);panel.scrollIntoView({block:'start'});panel.querySelector('input:not([type="hidden"]),select,textarea')?.focus({preventScroll:true})}));
document.querySelectorAll('details.user-editor').forEach((details,index)=>{
  if(typeof HTMLDialogElement==='undefined')return;
  const form=details.querySelector(':scope > form'),trigger=details.querySelector('summary');if(!form||!trigger)return;
  const dialog=document.createElement('dialog'),title=document.createElement('h2');dialog.className='admin-editor-dialog';dialog.id=`admin-editor-${index}`;title.id=dialog.id+'-title';title.textContent=details.classList.contains('binding-editor')?'Editar vínculo':'Editar usuário';dialog.setAttribute('aria-labelledby',title.id);trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-controls',dialog.id);dialog.append(title,form);details.after(dialog);
  details.addEventListener('toggle',()=>{if(details.open&&!dialog.open)dialog.showModal();else if(!details.open&&dialog.open)dialog.close()});
  dialog.addEventListener('keydown',event=>{if(event.key!=='Tab')return;const controls=[...dialog.querySelectorAll('input:not([type="hidden"]),select,textarea,button,a[href],[tabindex]')].filter(control=>!control.disabled&&control.tabIndex>=0&&control.getClientRects().length);const first=controls[0],last=controls[controls.length-1];if(!first)return;if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}});
  dialog.addEventListener('close',()=>{details.open=false;trigger.focus({preventScroll:true})});
});
document.querySelectorAll('[data-close-details]').forEach(button=>button.addEventListener('click',()=>{const dialog=button.closest('dialog');if(dialog){dialog.close();return}const details=button.closest('details');if(details)details.open=false}));

const curriculumPlan=document.querySelector('[data-curriculum-plan]');
if(curriculumPlan){
  const stage=curriculumPlan.querySelector('[data-curriculum-stage]'),year=curriculumPlan.querySelector('[data-curriculum-year]'),componentSelect=curriculumPlan.querySelector('[data-ability-component]'),query=curriculumPlan.querySelector('[data-ability-query]'),results=curriculumPlan.querySelector('[data-ability-results]'),status=curriculumPlan.querySelector('[data-ability-status]'),componentStatus=curriculumPlan.querySelector('[data-components-status]'),selected=curriculumPlan.querySelector('[data-selected-abilities]'),empty=curriculumPlan.querySelector('[data-no-abilities]');
  const checkedComponents=()=>[...curriculumPlan.querySelectorAll('[data-curriculum-components] input:checked')];
  const refreshEmpty=()=>{if(empty)empty.hidden=!!selected?.querySelector('[data-ability-id]')};
  const removeAbility=button=>{button.closest('[data-ability-id]')?.remove();refreshEmpty()};
  curriculumPlan.querySelectorAll('[data-remove-ability]').forEach(button=>button.addEventListener('click',()=>removeAbility(button)));
  const refreshComponents=()=>{const selectedValue=componentSelect?.value||'';let visible=0;curriculumPlan.querySelectorAll('[data-curriculum-components]>label').forEach(label=>{const show=!!stage?.value&&label.dataset.stage===stage.value;label.hidden=!show;if(show)visible++;if(!show)label.querySelector('input').checked=false});if(componentStatus)componentStatus.textContent=stage?.value?`${visible} componente(s) disponível(is) para a etapa selecionada.`:'Selecione a etapa para exibir seus componentes.';if(componentSelect){componentSelect.replaceChildren(new Option('Selecione',''));checkedComponents().forEach(input=>componentSelect.add(new Option(input.dataset.componentName||input.value,input.value)));if([...componentSelect.options].some(option=>option.value===selectedValue))componentSelect.value=selectedValue;}const activeIds=new Set(checkedComponents().map(input=>input.value));selected?.querySelectorAll('[data-ability-id]').forEach(item=>{if(!activeIds.has(item.dataset.componentId))item.remove()});refreshEmpty()};
  const refreshStage=(changed=false)=>{year?.querySelectorAll('option[data-stage]').forEach(option=>{option.hidden=!!stage?.value&&option.dataset.stage!==stage.value;if(option.hidden&&option.selected)year.value=''});if(changed){results?.replaceChildren();if(status)status.textContent='Etapa alterada. Selecione o ano/série e um componente desta etapa.';}refreshComponents()};
  stage?.addEventListener('change',()=>refreshStage(true));year?.addEventListener('change',()=>{results?.replaceChildren();if(status)status.textContent='Ano/série alterado. Faça uma nova busca.'});curriculumPlan.querySelectorAll('[data-curriculum-components] input').forEach(input=>input.addEventListener('change',refreshComponents));refreshStage();
  const addAbility=ability=>{if(selected?.querySelector(`[data-ability-id="${ability.id}"]`))return;const article=document.createElement('article');article.className='selected-ability';article.dataset.abilityId=String(ability.id);article.dataset.componentId=String(ability.componente_id);const hidden=document.createElement('input');hidden.type='hidden';hidden.name='habilidades[]';hidden.value=String(ability.id);const copy=document.createElement('div'),badge=document.createElement('span'),code=document.createElement('strong'),description=document.createElement('p'),remove=document.createElement('button');badge.className='badge';badge.textContent=ability.componente_nome;code.textContent=ability.codigo||'Sem código';description.textContent=ability.descricao;remove.type='button';remove.className='button small-button';remove.dataset.removeAbility='';remove.textContent='Remover';remove.addEventListener('click',()=>removeAbility(remove));copy.append(badge,code,description);article.append(hidden,copy,remove);selected?.append(article);refreshEmpty()};
  curriculumPlan.querySelector('[data-search-abilities]')?.addEventListener('click',async()=>{if(!stage?.value||!year?.value||!componentSelect?.value){if(status)status.textContent='Selecione etapa, ano/série e um componente marcado.';return}if(status)status.textContent='Buscando no catálogo local…';results?.replaceChildren();const params=new URLSearchParams({etapa:stage.value,ano:year.value,componente:componentSelect.value,q:query?.value||''});try{const response=await fetch('/apc/habilidades?'+params.toString(),{headers:{Accept:'application/json'}});if(!response.ok)throw new Error('search');const data=await response.json();if(status)status.textContent=`${data.resultados.length} resultado(s), limite de ${data.limite}.`;data.resultados.forEach(ability=>{const article=document.createElement('article'),copy=document.createElement('div'),code=document.createElement('strong'),description=document.createElement('p'),meta=document.createElement('small'),button=document.createElement('button');article.className='ability-result';code.textContent=ability.codigo||'Sem código';description.textContent=ability.descricao;meta.textContent=[ability.unidade_tematica,ability.objeto_conhecimento,ability.origem].filter(Boolean).join(' · ');button.type='button';button.className='button small-button';button.textContent='Adicionar';button.addEventListener('click',()=>addAbility(ability));copy.append(code,description,meta);article.append(copy,button);results?.append(article)})}catch(error){if(status)status.textContent='Não foi possível consultar o catálogo. Tente novamente.'}});
  query?.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();curriculumPlan.querySelector('[data-search-abilities]')?.click()}});refreshEmpty();
}

const formatCpf=value=>value.replace(/\D/g,'').slice(0,11).replace(/^(\d{3})(\d)/,'$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/,'$1.$2.$3').replace(/(\d{3})(\d{1,2})$/,'$1-$2');
document.querySelectorAll('[data-cpf-input]').forEach(input=>{input.value=formatCpf(input.value);input.addEventListener('input',()=>{input.value=formatCpf(input.value)})});

const reportForm=document.querySelector('[data-report-form]');
if(reportForm){
  const progress=reportForm.querySelector('[data-report-progress]');
  const progressLabel=reportForm.querySelector('[data-progress-label]');
  const missingOutput=reportForm.querySelector('[data-missing-fields]');
  const autosaveStatus=reportForm.querySelector('[data-autosave-status]');
  let saveTimer=null,saveInFlight=null,dirty=false,submitting=false;
  const reportState=()=>{
    const answer=reportForm.querySelector('input[name="possui_alunos_rav"]:checked')?.value;
    const selected=[...reportForm.querySelectorAll('[data-student-row]')].filter(row=>row.querySelector('input[type="checkbox"]')?.checked);
    const missing=[];let total=1,done=answer!==undefined?1:0;
    if(answer===undefined)missing.push('Informe se existem alunos que realizarão o RAV.');
    if(answer==='1'){
      total+=selected.length+2;
      if(!selected.length)missing.push('Adicione ao menos um aluno que realizará o RAV.');
      selected.forEach(row=>{const name=row.querySelector('td:nth-child(2) strong')?.textContent||'Aluno';const grade=row.querySelector('.student-grade')?.value;if(grade!=='')done++;else missing.push(`Informe a nota parcial de ${name}.`);row.classList.toggle('incomplete',grade==='')});
      const difficulties=[...reportForm.querySelectorAll('input[name="dificuldades_turma[]"]:checked')];
      const measures=[...reportForm.querySelectorAll('input[name="medidas_adotadas[]"]:checked')];
      const otherDifficulty=difficulties.find(input=>input.value==='OUTROS');
      const otherMeasure=measures.find(input=>input.value==='OUTROS');
      const difficultyComplete=difficulties.length&&(!otherDifficulty||document.getElementById(otherDifficulty.dataset.otherTarget||'')?.value.trim());
      const measuresComplete=measures.length&&(!otherMeasure||document.getElementById(otherMeasure.dataset.otherTarget||'')?.value.trim());
      if(difficultyComplete)done++;else missing.push(difficulties.length?'Especifique as outras dificuldades da turma.':'Marque as dificuldades observadas na turma.');
      if(measuresComplete)done++;else missing.push(measures.length?'Especifique as outras medidas adotadas.':'Marque as medidas adotadas para a turma.');
      const sections=[...reportForm.querySelectorAll('.class-pedagogical-fields')];
      sections[0]?.classList.toggle('incomplete',!difficultyComplete);
      sections[1]?.classList.toggle('incomplete',!measuresComplete);
    }else reportForm.querySelectorAll('[data-student-row],.class-pedagogical-fields').forEach(item=>item.classList.remove('incomplete'));
    const value=answer==='0'?100:Math.round(done/Math.max(total,1)*100);
    return{value,missing,answer};
  };
  const renderProgress=()=>{const state=reportState();if(progress){progress.value=state.value;progress.textContent=`${state.value}%`;}if(progressLabel)progressLabel.textContent=`${state.value}% preenchido`;if(missingOutput)missingOutput.textContent=state.missing.length?state.missing.slice(0,3).join(' • '):'Todos os campos obrigatórios estão preenchidos.';return state};
  const autosave=()=>{if(!dirty||submitting)return saveInFlight||Promise.resolve();const state=reportState();if(state.answer===undefined)return Promise.resolve();dirty=false;if(autosaveStatus)autosaveStatus.textContent='Salvando alterações…';saveInFlight=fetch(reportForm.dataset.autosaveUrl,{method:'POST',body:new FormData(reportForm),headers:{'X-Requested-With':'XMLHttpRequest'}}).then(response=>{if(!response.ok)throw new Error('save');return response.json()}).then(data=>{const version=reportForm.querySelector('[data-report-version]');if(version)version.value=String(data.version);if(autosaveStatus)autosaveStatus.textContent=`✓ Alterações salvas às ${data.saved_at}`}).catch(()=>{dirty=true;if(autosaveStatus)autosaveStatus.textContent='Não foi possível salvar automaticamente. Use “Salvar para continuar depois”.'}).finally(()=>{saveInFlight=null});return saveInFlight};
  const scheduleSave=()=>{dirty=true;renderProgress();if(saveTimer)clearTimeout(saveTimer);saveTimer=setTimeout(autosave,1500)};
  reportForm.addEventListener('input',scheduleSave);reportForm.addEventListener('change',scheduleSave);
  reportForm.addEventListener('submit',event=>{const state=renderProgress();const action=event.submitter?.value||'rascunho';if(action==='enviar'&&state.missing.length){event.preventDefault();alert('Antes de enviar, corrija:\n\n'+state.missing.slice(0,8).join('\n'));reportForm.querySelector('.incomplete')?.scrollIntoView({behavior:preferredScrollBehavior(),block:'center'});return}if(saveTimer||saveInFlight){event.preventDefault();if(saveTimer){clearTimeout(saveTimer);saveTimer=null;}const finish=saveInFlight||autosave();finish.finally(()=>{submitting=true;const field=document.createElement('input');field.type='hidden';field.name='acao';field.value=action;reportForm.appendChild(field);HTMLFormElement.prototype.submit.call(reportForm)})}});
  window.addEventListener('beforeunload',event=>{if(dirty&&!submitting){event.preventDefault();event.returnValue=''}});renderProgress();
}

const councilDocumentForm=document.querySelector('[data-document-form]');
if(councilDocumentForm){
  const sections=[...councilDocumentForm.querySelectorAll('[data-document-section]')];
  const filledOutput=document.querySelector('[data-document-filled]');
  const progress=document.querySelector('[data-document-progress]');
  const autosaveOutput=document.querySelector('[data-document-autosave]');
  let timer=null,inFlight=null,dirty=false,submitting=false;
  const refreshDocument=()=>{
    let filled=0;
    sections.forEach(section=>{const textarea=section.querySelector('textarea');if(!textarea)return;const complete=textarea.value.trim()!=='';if(complete)filled++;section.classList.toggle('is-empty',!complete);section.classList.remove('incomplete');const state=section.querySelector('.section-state');if(state)state.textContent=complete?'Relato preenchido':'Aguardando relato';const print=section.querySelector('[data-print-narrative]');if(print)print.textContent=complete?textarea.value:'Sem relato registrado.'});
    if(filledOutput)filledOutput.textContent=String(filled);if(progress)progress.value=filled;return{filled,missing:sections.length-filled};
  };
  const saveDocument=()=>{if(!dirty||submitting)return inFlight||Promise.resolve();dirty=false;if(autosaveOutput)autosaveOutput.textContent='Salvando alterações…';inFlight=fetch(councilDocumentForm.dataset.autosaveUrl,{method:'POST',body:new FormData(councilDocumentForm),headers:{'X-Requested-With':'XMLHttpRequest'}}).then(response=>{if(!response.ok)throw new Error('save');return response.json()}).then(data=>{Object.entries(data.versions||{}).forEach(([id,version])=>{const field=councilDocumentForm.querySelector(`[data-document-version="${id}"]`);if(field)field.value=String(version)});if(autosaveOutput)autosaveOutput.textContent=`✓ Alterações salvas às ${data.saved_at}`}).catch(()=>{dirty=true;if(autosaveOutput)autosaveOutput.textContent='Não foi possível salvar automaticamente. Use “Salvar e continuar depois”.'}).finally(()=>{inFlight=null});return inFlight};
  const scheduleDocumentSave=()=>{dirty=true;refreshDocument();if(timer)clearTimeout(timer);timer=setTimeout(saveDocument,1500)};
  councilDocumentForm.addEventListener('input',scheduleDocumentSave);
  councilDocumentForm.addEventListener('submit',event=>{const action=event.submitter?.value||'rascunho';const state=refreshDocument();if(action==='enviar'&&state.missing){event.preventDefault();sections.filter(section=>!section.querySelector('textarea')?.value.trim()).forEach(section=>section.classList.add('incomplete'));alert(`Preencha todas as turmas antes de enviar. Ainda faltam ${state.missing} seção(ões).`);councilDocumentForm.querySelector('.incomplete')?.scrollIntoView({behavior:preferredScrollBehavior(),block:'center'});return}if(timer||inFlight){event.preventDefault();if(timer){clearTimeout(timer);timer=null;}const finish=inFlight||saveDocument();finish.finally(()=>{submitting=true;const actionField=document.createElement('input');actionField.type='hidden';actionField.name='acao';actionField.value=action;councilDocumentForm.appendChild(actionField);HTMLFormElement.prototype.submit.call(councilDocumentForm)})}else submitting=true});
  window.addEventListener('beforeunload',event=>{if(dirty&&!submitting){event.preventDefault();event.returnValue=''}});
  refreshDocument();
}

const collectiveDocument=document.querySelector('[data-collective-document]');
if(collectiveDocument){
  const classSections=[...collectiveDocument.querySelectorAll('[data-collective-class]')];
  let hasUnsavedChanges=false;
  const refreshUnsavedState=()=>{hasUnsavedChanges=document.querySelector('[data-document-title][data-dirty="1"], [data-opening-content][data-dirty="1"], [data-shared-content][data-dirty="1"]')!==null};
  const finalOutput=collectiveDocument.querySelector('[data-final-narrative]');
  const finalLine=collectiveDocument.querySelector('.final-council-line');
  const contributionText=element=>(element instanceof HTMLTextAreaElement?element.value:element.textContent||'').trim();
  const rebuildFinalNarrative=()=>{const openingField=document.querySelector('[data-opening-content]');const openingReadonly=document.querySelector('[data-opening-readonly]');const opening=openingField?.value.trim()||(openingReadonly?.dataset.openingEmpty==='1'?'':openingReadonly?.textContent.trim())||'';const parts=opening?[opening]:[];classSections.forEach(section=>{const editable=section.querySelector('[data-shared-content]');const readonly=section.querySelector('[data-class-readonly]');const classText=contributionText(editable||readonly);if(classText&&!(!editable&&classText==='Nenhum professor escreveu nesta turma até o momento.'))parts.push(classText)});if(finalOutput)finalOutput.textContent=parts.join(' ')||'O documento ainda não possui texto.';if(finalLine)finalLine.hidden=parts.length===0};
  document.querySelectorAll('[data-document-view]').forEach(button=>button.addEventListener('click',()=>{const final=button.dataset.documentView==='final';collectiveDocument.querySelector('[data-document-editor]').hidden=final;collectiveDocument.querySelector('[data-document-final]').hidden=!final;document.querySelectorAll('[data-document-view]').forEach(item=>{item.classList.toggle('primary',item===button);item.setAttribute('aria-pressed',String(item===button))});if(final)rebuildFinalNarrative()}));
  const titleField=document.querySelector('[data-document-title]');
  if(titleField){
    const titleStatus=document.querySelector('[data-title-save-status]');
    const titleOutput=collectiveDocument.querySelector('[data-final-document-title]');
    const titleCsrf=document.querySelector('[data-opening-csrf]')?.value||'';
    let lastSavedTitle=titleField.value,titleDirty=false,titleTimer=null,titleInFlight=null,titleInFlightValue=null,titleConflict=false,titleSaveUncertain=false;
    const refreshTitleDirty=()=>{titleDirty=titleField.value!==lastSavedTitle||(titleInFlightValue!==null&&titleField.value!==titleInFlightValue)||titleSaveUncertain;titleField.dataset.dirty=titleDirty?'1':'0';refreshUnsavedState()};
    const showTitle=()=>{if(titleOutput)titleOutput.textContent=titleField.value.trim()||titleField.dataset.defaultTitle||''};
    const saveTitle=()=>{
      if(titleInFlight)return titleInFlight;
      if(!titleDirty||titleConflict)return Promise.resolve(!titleDirty);
      const sentTitle=titleField.value;
      titleInFlightValue=sentTitle;
      if(titleStatus)titleStatus.textContent='Salvando título…';
      const body=new FormData();body.append('_csrf',titleCsrf);body.append('titulo',sentTitle);body.append('versao',titleField.dataset.titleVersion||'0');
      titleInFlight=fetch(titleField.dataset.titleAutosaveUrl,{method:'POST',body,headers:{'X-Requested-With':'XMLHttpRequest'}}).then(async response=>{if(!response.ok){if(response.status===409)throw new Error('conflict');throw new Error('save')}return response.json()}).then(data=>{
        titleField.dataset.titleVersion=String(data.version);
        lastSavedTitle=sentTitle;
        if(titleField.value===sentTitle){titleField.value=data.title;lastSavedTitle=data.title}
        titleInFlightValue=null;titleSaveUncertain=false;
        refreshTitleDirty();showTitle();
        if(titleStatus)titleStatus.textContent=`✓ Título salvo às ${data.saved_at}.`;
        return true;
      }).catch(error=>{
        titleConflict=error.message==='conflict';titleInFlightValue=null;titleSaveUncertain=true;refreshTitleDirty();
        if(titleStatus)titleStatus.textContent=titleConflict?'O título foi alterado em outra sessão. Recarregue a página.':'Não foi possível salvar o título.';
        return false;
      }).finally(()=>{titleInFlight=null;if(titleDirty&&!titleConflict&&titleField.value!==sentTitle)void saveTitle()});
      return titleInFlight;
    };
    titleField.addEventListener('input',()=>{
      if(titleTimer)clearTimeout(titleTimer);
      refreshTitleDirty();showTitle();
      if(!titleDirty){if(titleStatus)titleStatus.textContent='Título sem alterações pendentes.';return}
      if(titleStatus)titleStatus.textContent=titleConflict?'O título foi alterado em outra sessão. Recarregue a página.':'Alterações aguardando salvamento…';
      if(!titleConflict)titleTimer=setTimeout(saveTitle,1200);
    });
  }
  const openingField=document.querySelector('[data-opening-content]');
  if(openingField){const openingStatus=document.querySelector('[data-opening-save-status]');const openingCsrf=document.querySelector('[data-opening-csrf]')?.value||'';let openingTimer=null,openingInFlight=null,openingDirty=false;const saveOpening=()=>{if(openingInFlight)return openingInFlight.then(saved=>openingDirty?saveOpening():saved);if(!openingDirty)return Promise.resolve(true);openingDirty=false;if(openingStatus)openingStatus.textContent='Salvando abertura…';const body=new FormData();body.append('_csrf',openingCsrf);body.append('texto',openingField.value);body.append('versao',openingField.dataset.version||'0');openingInFlight=fetch(openingField.dataset.autosaveUrl,{method:'POST',body,headers:{'X-Requested-With':'XMLHttpRequest'}}).then(async response=>{if(!response.ok){if(response.status===409)throw new Error('conflict');throw new Error('save')}return response.json()}).then(data=>{openingField.dataset.version=String(data.version);if(!openingDirty)openingField.dataset.dirty='0';refreshUnsavedState();if(openingStatus)openingStatus.textContent=`✓ Abertura salva às ${data.saved_at}.`;return true}).catch(error=>{openingDirty=true;openingField.dataset.dirty='1';refreshUnsavedState();if(openingStatus)openingStatus.textContent=error.message==='conflict'?'A abertura foi alterada em outra sessão. Recarregue a página.':'Não foi possível salvar a abertura.';return false}).finally(()=>{openingInFlight=null});return openingInFlight};openingField.addEventListener('input',()=>{openingDirty=true;openingField.dataset.dirty='1';refreshUnsavedState();rebuildFinalNarrative();if(openingStatus)openingStatus.textContent='Alterações aguardando salvamento…';if(openingTimer)clearTimeout(openingTimer);openingTimer=setTimeout(saveOpening,1200)})}
  const applyClassFilter=mode=>{classSections.forEach(section=>section.hidden=mode==='mine'&&section.dataset.mine!=='1');document.querySelectorAll('[data-class-filter]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.classFilter===mode)))};
  document.querySelectorAll('[data-class-filter]').forEach(button=>button.addEventListener('click',()=>applyClassFilter(button.dataset.classFilter||'all')));
  if(document.querySelector('[data-class-filter="mine"]'))applyClassFilter('mine');
  document.querySelector('[data-class-jump]')?.addEventListener('change',event=>{const target=document.getElementById(event.target.value);if(!target)return;if(target.hidden)applyClassFilter('all');target.open=true;target.scrollIntoView({behavior:preferredScrollBehavior(),block:'start'});history.replaceState(null,'','#'+target.id)});
  if(location.hash){const target=document.getElementById(location.hash.slice(1));if(target?.matches('[data-collective-class]'))target.open=true}

  const editableClassesUrl=collectiveDocument.dataset.editableClassesUrl;
  if(editableClassesUrl){
    const finalizedSections=classSections.filter(section=>section.querySelector('[data-finalized-note]'));
    const hasEditableSections=collectiveDocument.querySelector('[data-shared-content]')!==null;
    const reloadClass=section=>{
      history.replaceState(history.state,'','#'+section.id);
      location.reload();
    };
    finalizedSections.forEach(section=>{
      section.querySelector('[data-refresh-reopened-class] button').addEventListener('click',()=>reloadClass(section));
    });
    let checking=false;
    const checkForReopenedClasses=async()=>{
      if(document.hidden||checking)return;
      checking=true;
      try{
        const response=await fetch(editableClassesUrl,{cache:'no-store'});
        if(!response.ok)return;
        const {turmas}=await response.json();
        const editableIds=new Set(turmas);
        const reopenedSections=finalizedSections.filter(section=>editableIds.has(Number(section.dataset.classId)));
        if(reopenedSections.length&&!hasEditableSections&&!document.hidden){
          reloadClass(reopenedSections.find(section=>section.open)||reopenedSections[0]);
          return;
        }
        finalizedSections.forEach(section=>{
          const reopened=editableIds.has(Number(section.dataset.classId));
          const refresh=section.querySelector('[data-refresh-reopened-class]');
          if(reopened===!refresh.hidden)return;
          refresh.hidden=!reopened;
          section.querySelector('[data-finalized-note]').textContent=reopened
            ?'A edição desta turma foi liberada. Atualize o conselho para voltar a editar.'
            :'Sua participação está finalizada. Solicite à coordenação ou administração a liberação para editar novamente.';
          section.querySelector('.class-responsibility').textContent=reopened?'Edição liberada':'Você finalizou';
        });
      }catch{
        // Keep the last known status until the next check.
      }finally{
        checking=false;
      }
    };
    document.addEventListener('visibilitychange',checkForReopenedClasses);
    window.addEventListener('pageshow',event=>{if(event.persisted)void checkForReopenedClasses()});
    setInterval(checkForReopenedClasses,15000);
    void checkForReopenedClasses();
  }

  classSections.forEach(section=>{
    const textarea=section.querySelector('[data-shared-content]');
    const csrf=section.querySelector('[data-class-csrf]')?.value||section.querySelector('input[name="_csrf"]')?.value||'';
    const render=()=>{const readonly=section.querySelector('[data-class-readonly]');const text=contributionText(textarea||readonly);section.classList.toggle('is-empty',text===''||text==='Nenhum professor escreveu nesta turma até o momento.');rebuildFinalNarrative()};
    if(textarea?.dataset.collaborationToken){textarea.addEventListener('collaboration:update',render);section.querySelector('[data-finalize-class]')?.addEventListener('submit',event=>{if(!textarea.value.trim()){event.preventDefault();alert('Escreva no texto da turma antes de finalizar.')}});render();return}
    let timer=null,inFlight=null,dirty=false,lastValue=textarea?.value||'',operations=[],lockToken='',lockInFlight=null,lastActivity=0;
    const status=section.querySelector('[data-shared-save-status]');
    const badge=section.querySelector('[data-lock-badge]');
    const requestLock=(renew=false)=>{if(!textarea)return Promise.resolve(false);if(lockToken&&!renew){lastActivity=Date.now();return Promise.resolve(true)}if(lockInFlight)return lockInFlight;const body=new FormData();body.append('_csrf',csrf);body.append('lock_token',lockToken);if(status&&!renew)status.textContent='Verificando disponibilidade da turma…';lockInFlight=fetch(textarea.dataset.lockUrl,{method:'POST',body,headers:{'X-Requested-With':'XMLHttpRequest'}}).then(response=>{if(!response.ok)throw new Error('lock');return response.json()}).then(data=>{if(!data.acquired){textarea.readOnly=true;if(badge){badge.textContent='Em edição';badge.classList.remove('status-rascunho');badge.classList.add('status-pendente')}if(status)status.textContent=`${data.locked_by} está editando esta turma. Tente novamente em cerca de um minuto.`;return false}lockToken=data.token;textarea.readOnly=false;if(!renew){lastActivity=Date.now();textarea.focus()}if(badge){badge.textContent='Reservada para você';badge.classList.remove('status-pendente');badge.classList.add('status-rascunho')}if(status&&!renew)status.textContent='Edição liberada. O salvamento automático está ativo.';return true}).catch(()=>{textarea.readOnly=true;if(status)status.textContent='Não foi possível reservar esta turma para edição. Tente novamente.';return false}).finally(()=>{lockInFlight=null});return lockInFlight};
    const releaseLock=beacon=>{if(!textarea||!lockToken)return;const body=new FormData();body.append('_csrf',csrf);body.append('lock_token',lockToken);const url=textarea.dataset.releaseLockUrl;lockToken='';if(beacon&&navigator.sendBeacon){navigator.sendBeacon(url,body);return}fetch(url,{method:'POST',body,keepalive:true,headers:{'X-Requested-With':'XMLHttpRequest'}}).catch(()=>{});textarea.readOnly=true;textarea.blur();if(badge){badge.textContent='Disponível';badge.classList.remove('status-pendente');badge.classList.add('status-rascunho')}if(status)status.textContent='Bloqueio liberado por inatividade. Clique no texto para editar novamente.'};
    const save=()=>{if(!textarea)return Promise.resolve(true);if(inFlight)return inFlight.then(saved=>dirty?save():saved);if(!dirty)return Promise.resolve(true);if(!lockToken){if(status)status.textContent='Clique no texto para obter o bloqueio antes de salvar.';return Promise.resolve(false)}dirty=false;const sentOperations=operations;operations=[];const sentContent=textarea.value;if(status)status.textContent='Salvando texto coletivo…';const body=new FormData();body.append('_csrf',csrf);body.append('lock_token',lockToken);body.append('conteudo',sentContent);body.append('versao',textarea.dataset.version||'0');body.append('operacoes',JSON.stringify(sentOperations));inFlight=fetch(textarea.dataset.autosaveUrl,{method:'POST',body,headers:{'X-Requested-With':'XMLHttpRequest'}}).then(async response=>{if(!response.ok){if(response.status===409)throw new Error('conflict');if(response.status===423)throw new Error('lock');if(response.status===422)throw new Error('protected');throw new Error('save')}return response.json()}).then(data=>{textarea.dataset.version=String(data.version);if(!dirty)textarea.dataset.dirty='0';refreshUnsavedState();section.classList.remove('save-conflict');if(status)status.textContent=`✓ Texto salvo às ${data.saved_at}. Turma reservada para você.`;return true}).catch(error=>{operations=[...sentOperations,...operations];dirty=true;textarea.dataset.dirty='1';refreshUnsavedState();section.classList.add('save-conflict');if(error.message==='lock'){lockToken='';textarea.readOnly=true}if(status)status.textContent=error.message==='conflict'?'O documento mudou em outra sessão. Recarregue a página antes de continuar.':error.message==='lock'?'Seu bloqueio expirou. Clique novamente no texto para tentar reservar a turma.':error.message==='protected'?'Você só pode alterar ou apagar os trechos que escreveu. Use Ctrl+Z ou recarregue a página.':'Não foi possível salvar. O sistema tentará novamente quando você escrever.';return false}).finally(()=>{inFlight=null});return inFlight};
    textarea?.addEventListener('focus',()=>requestLock(false));textarea?.addEventListener('click',()=>{if(!lockToken)requestLock(false)});
    textarea?.addEventListener('input',()=>{if(!lockToken)return;lastActivity=Date.now();const before=Array.from(lastValue),after=Array.from(textarea.value);let start=0;while(start<before.length&&start<after.length&&before[start]===after[start])start++;let suffix=0;while(suffix<before.length-start&&suffix<after.length-start&&before[before.length-1-suffix]===after[after.length-1-suffix])suffix++;const deleteCount=before.length-start-suffix;const insert=after.slice(start,after.length-suffix).join('');if(deleteCount||insert!=='')operations.push({start,delete:deleteCount,insert});lastValue=textarea.value;dirty=true;textarea.dataset.dirty='1';refreshUnsavedState();section.classList.remove('save-conflict');render();if(status)status.textContent='Alterações aguardando salvamento…';if(timer)clearTimeout(timer);timer=setTimeout(save,1200)});
    if(textarea){setInterval(()=>{if(!lockToken)return;if(Date.now()-lastActivity>=60000){releaseLock(false);return}requestLock(true)},15000);window.addEventListener('pagehide',()=>releaseLock(true))}
    section.querySelector('[data-finalize-class]')?.addEventListener('submit',async event=>{
      event.preventDefault();
      const form=event.currentTarget,button=event.submitter||form.querySelector('button');
      if(form.dataset.finalizing==='1')return;
      if(!textarea?.value.trim()){alert('Escreva no texto da turma antes de finalizar.');return}
      if(timer){clearTimeout(timer);timer=null}
      form.dataset.finalizing='1';if(button)button.disabled=true;
      try{
        let saved=await save();
        while(saved&&dirty)saved=await save();
        if(saved){HTMLFormElement.prototype.submit.call(form);return}
      }catch{
        if(status)status.textContent='Não foi possível finalizar. Seu texto permanece nesta página; confira o salvamento e tente novamente.';
      }
      delete form.dataset.finalizing;if(button)button.disabled=false;
    });
    render();
  });
  rebuildFinalNarrative();
  window.addEventListener('beforeunload',event=>{if(hasUnsavedChanges){event.preventDefault();event.returnValue=''}});
}
