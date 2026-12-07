<?php declare(strict_types=1);

namespace Tests;

use PDO;
use PHPUnit\Framework\TestCase;
use PreConselho\Repositories\AppRepository;
use PreConselho\Services\CouncilDocumentService;
use PreConselho\Controllers\WebController;
use PreConselho\Integration\SecretariaApiClient;
use PreConselho\Support\Csrf;
use Shared\Exceptions\HttpException;
use Shared\Http\Request;
use Shared\Support\View;

final class CouncilDocumentServiceTest extends TestCase
{
    private PDO $db;
    private CouncilDocumentService $service;

    protected function setUp(): void
    {
        $this->db=new PDO('sqlite::memory:');
        $this->db->setAttribute(PDO::ATTR_ERRMODE,PDO::ERRMODE_EXCEPTION);
        $this->db->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE,PDO::FETCH_ASSOC);
        $migrations=glob(dirname(__DIR__).'/apps/preconselho-web/database/migrations/*.sql')?:[];sort($migrations);
        foreach($migrations as$migration)$this->db->exec((string)file_get_contents($migration));
        $hash=password_hash('interno',PASSWORD_DEFAULT);
        $this->db->exec("INSERT INTO usuarios(id,nome,email,senha_hash,perfil)VALUES(1,'Coordenação','c@test','$hash','COORDENADOR'),(2,'Professor Um','p1@test','$hash','PROFESSOR'),(3,'Professor Dois','p2@test','$hash','PROFESSOR'),(4,'Administração','a@test','$hash','ADMIN');INSERT INTO professores(id,usuario_id)VALUES(1,2),(2,3);INSERT INTO vinculos_professor_turma(id,professor_id,turma_externa_id,turma_nome_snapshot,turma_ano_letivo_snapshot,turno)VALUES(1,1,10,'1º ano',2026,'MATUTINO'),(2,2,10,'1º ano',2026,'MATUTINO'),(3,1,20,'2º ano',2026,'MATUTINO'),(4,2,30,'3º ano',2026,'VESPERTINO');INSERT INTO periodos_pre_conselho(id,nome,ano_letivo,etapa,data_inicio,data_fim,status,criado_por,turno)VALUES(1,'3º Bimestre',2026,'3º','2020-01-01','2099-12-31','ABERTO',1,'MATUTINO')");
        $this->service=new CouncilDocumentService(new AppRepository($this->db));
        $this->service->synchronizePeriod(1);
    }

    public function testTodosVeemMesmoDocumentoMasProfessorEditaSomenteSuasTurmas(): void
    {
        $teacherOne=$this->service->document(1,2,'PROFESSOR');
        $teacherTwo=$this->service->document(1,3,'PROFESSOR');
        self::assertCount(2,$teacherOne['classes']);
        self::assertCount(2,$teacherTwo['classes']);
        self::assertSame(2,count(array_filter($teacherOne['classes'],static fn(array$c):bool=>(bool)$c['minha_turma'])));
        self::assertSame(1,count(array_filter($teacherTwo['classes'],static fn(array$c):bool=>(bool)$c['minha_turma'])));
    }

    public function testDocumentoCarregaSomenteVinculosDoTurnoEscolhido(): void
    {
        $this->db->exec("INSERT INTO periodos_pre_conselho(id,nome,ano_letivo,etapa,data_inicio,data_fim,status,criado_por,turno)VALUES(2,'3º Bimestre',2026,'3º','2020-01-01','2099-12-31','ABERTO',1,'VESPERTINO')");
        $this->service->synchronizePeriod(2);
        $document=$this->service->document(2,3,'PROFESSOR');
        self::assertSame('VESPERTINO',$document['period']['turno']);
        self::assertCount(1,$document['classes']);
        self::assertSame('3º ano',$document['classes'][0]['turma_nome_snapshot']);
        self::assertStringContainsString('turno vespertino',$document['opening']['texto']);
    }

    public function testSomenteCoordenacaoOuAdministracaoEditaAberturaDaAta(): void
    {
        $opening=$this->service->document(1,1,'COORDENADOR')['opening'];
        self::assertStringContainsString('No dia ___',(string)$opening['texto']);
        $saved=$this->service->saveOpening(1,'Abertura definida pela coordenação.',(int)$opening['versao'],1,'COORDENADOR');
        self::assertSame(2,$saved['version']);
        self::assertSame('Abertura definida pela coordenação.',(string)$this->db->query('SELECT texto FROM documento_aberturas WHERE periodo_id=1')->fetchColumn());
        try{$this->service->saveOpening(1,'Tentativa do professor.',2,2,'PROFESSOR');self::fail('O professor não deveria editar a abertura.');}
        catch(HttpException$exception){self::assertSame(403,$exception->status);}
    }

    public function testTituloPadraoPermissoesEVersoesIndependentesDaAbertura(): void
    {
        $document=$this->service->document(1,1,'COORDENADOR');
        $default='Ata de Reunião do Conselho de Classe · 3º Bimestre de 2026';
        self::assertSame($default,$document['title']);
        self::assertNull($document['opening']['titulo']);
        $openingText=$document['opening']['texto'];
        $saved=$this->service->saveTitle(1,'  Ata especial de 2026  ',1,1,'COORDENADOR');
        self::assertSame(2,$saved['version']);self::assertSame('Ata especial de 2026',$saved['title']);
        self::assertSame('Ata especial de 2026',$this->service->document(1,2,'PROFESSOR')['title']);
        self::assertSame(1,(int)$this->db->query('SELECT versao FROM documento_aberturas WHERE periodo_id=1')->fetchColumn());
        self::assertSame($openingText,(string)$this->db->query('SELECT texto FROM documento_aberturas WHERE periodo_id=1')->fetchColumn());
        try{$this->service->saveTitle(1,'Título antigo',1,4,'ADMIN');self::fail('A versão anterior deveria causar conflito.');}
        catch(HttpException$exception){self::assertSame(409,$exception->status);self::assertSame('VERSION_CONFLICT',$exception->errorCode);}
        $openingSaved=$this->service->saveOpening(1,'Abertura independente.',1,1,'COORDENADOR');
        self::assertSame(2,$openingSaved['version']);
        $adminSaved=$this->service->saveTitle(1,'Título do administrador',2,4,'ADMIN');
        self::assertSame(3,$adminSaved['version']);
        self::assertSame(2,(int)$this->db->query('SELECT versao FROM documento_aberturas WHERE periodo_id=1')->fetchColumn());
        try{$this->service->saveTitle(1,'Professor não pode',3,2,'PROFESSOR');self::fail('Professor não pode editar o título.');}
        catch(HttpException$exception){self::assertSame(403,$exception->status);}
        try{$this->service->saveTitle(1,str_repeat('A',301),3,1,'COORDENADOR');self::fail('Título grande demais deveria falhar.');}
        catch(HttpException$exception){self::assertSame(422,$exception->status);self::assertSame('TITLE_TOO_LONG',$exception->errorCode);}
        $reset=$this->service->saveTitle(1,'',3,1,'COORDENADOR');
        self::assertSame($default,$reset['title']);
        self::assertNull($this->db->query('SELECT titulo FROM documento_aberturas WHERE periodo_id=1')->fetchColumn());
        $this->db->exec("UPDATE documento_aberturas SET titulo='' WHERE periodo_id=1");
        self::assertSame($default,$this->service->document(1,1,'COORDENADOR')['title']);
    }

    public function testTituloNaoPodeSerEditadoComPeriodoFechado(): void
    {
        $this->db->exec("UPDATE periodos_pre_conselho SET status='ENCERRADO' WHERE id=1");
        try{$this->service->saveTitle(1,'Título fechado',1,1,'COORDENADOR');self::fail('Período fechado deveria bloquear edição.');}
        catch(HttpException$exception){self::assertSame(422,$exception->status);self::assertSame('DOCUMENT_LOCKED',$exception->errorCode);}
    }

    public function testTituloPersonalizadoApareceNaAtaFinalSemCampoEditavelParaProfessor(): void
    {
        $title='Ata do Conselho de Classe do 3º Bimestre – Ano Letivo 2026';
        $this->service->saveTitle(1,$title,1,1,'COORDENADOR');
        $view=new View(dirname(__DIR__).'/apps/preconselho-web/resources/views');
        $_SERVER['REQUEST_URI']='/documentos/1';
        $_SESSION['user']=['id'=>1,'nome'=>'Coordenação','perfil'=>'COORDENADOR'];
        $coord=$view->render('document',['document'=>$this->service->document(1,1,'COORDENADOR'),'period'=>1,'title'=>'Documento coletivo']);
        self::assertStringContainsString('data-document-title',$coord);
        self::assertStringContainsString('data-title-version="2"',$coord);
        self::assertStringContainsString('<h2 data-final-document-title>'.$title.'</h2>',$coord);
        self::assertStringContainsString('data-document-final hidden',$coord);
        self::assertStringContainsString('.final-document-preview,.final-document-preview[hidden]{display:block!important}',(string)file_get_contents(dirname(__DIR__).'/apps/preconselho-web/public/assets/app.css'));
        $_SESSION['user']=['id'=>2,'nome'=>'Professor Um','perfil'=>'PROFESSOR'];
        $teacher=$view->render('document',['document'=>$this->service->document(1,2,'PROFESSOR'),'period'=>1,'title'=>'Documento coletivo']);
        self::assertStringNotContainsString('data-document-title',$teacher);
        self::assertStringContainsString('data-title-readonly',$teacher);
        self::assertStringContainsString('<h2 data-final-document-title>'.$title.'</h2>',$teacher);
    }

    public function testProfessorPodeConfigurarAsQuatroMargensDeImpressao(): void
    {
        $_SESSION['user']=['id'=>2,'nome'=>'Professor Um','perfil'=>'PROFESSOR'];
        $_SERVER['REQUEST_URI']='/documentos/1';
        $view=new View(dirname(__DIR__).'/apps/preconselho-web/resources/views');
        $html=$view->render('document',['document'=>$this->service->document(1,2,'PROFESSOR'),'period'=>1,'title'=>'Documento coletivo']);

        self::assertStringContainsString('data-open-print-margins',$html);
        self::assertStringContainsString('data-print-margins-dialog',$html);
        foreach(['top'=>3,'right'=>2,'bottom'=>2,'left'=>3] as $side=>$centimeters){
            self::assertMatchesRegularExpression('/<input\b[^>]*\bname="'.$side.'"[^>]*\bvalue="'.$centimeters.'"/',$html);
        }
    }

    public function testAutosaveTitleControllerValidaCsrfERetornaVersao(): void
    {
        $_SESSION['user']=['id'=>1,'nome'=>'Coordenação','perfil'=>'COORDENADOR'];
        $controller=new WebController(new AppRepository($this->db),new View(dirname(__DIR__).'/apps/preconselho-web/resources/views'),new SecretariaApiClient());
        $csrf=Csrf::token();
        try{$controller->autosaveTitle(new Request('POST','/documentos/1/titulo/autosave',[],['_csrf'=>'inválido','titulo'=>'Ata','versao'=>1],[]),['periodo'=>1]);self::fail('CSRF inválido deveria ser recusado.');}
        catch(HttpException$exception){self::assertSame(419,$exception->status);}
        $response=$controller->autosaveTitle(new Request('POST','/documentos/1/titulo/autosave',[],['_csrf'=>$csrf,'titulo'=>'Ata salva','versao'=>1],[]),['periodo'=>1]);
        $saved=json_decode($response->body,true,512,JSON_THROW_ON_ERROR);
        self::assertTrue($saved['success']);self::assertSame(2,$saved['version']);self::assertSame('Ata salva',$saved['title']);self::assertSame('Coordenação',$saved['updated_by']);
    }

    public function testAdministradorGerenciaLinhasDoRodapeComLegadoVersaoELinhaVazia(): void
    {
        $document=$this->service->document(1,4,'ADMIN');
        self::assertSame(['Coordenação pedagógica','Gestão escolar'],$document['footerLines']);
        $this->db->exec("UPDATE documento_aberturas SET assinatura_coordenacao='Coordenação antiga',assinatura_gestao='Gestão antiga' WHERE periodo_id=1");
        self::assertSame(['Coordenação antiga','Gestão antiga'],$this->service->document(1,4,'ADMIN')['footerLines']);
        $openingText=$document['opening']['texto'];
        try{$this->service->saveFooterLines(1,['Outra linha'],1,1,'COORDENADOR');self::fail('Coordenação não deve editar as linhas do rodapé.');}
        catch(HttpException$exception){self::assertSame(403,$exception->status);}
        try{$this->service->saveFooterLines(1,['Outra linha'],1,2,'PROFESSOR');self::fail('Professor não deve editar as linhas do rodapé.');}
        catch(HttpException$exception){self::assertSame(403,$exception->status);}
        $this->service->saveFooterLines(1,['Maria <Diretora>','','Equipe gestora'],1,4,'ADMIN');
        $document=$this->service->document(1,2,'PROFESSOR');
        self::assertSame(['Maria <Diretora>','','Equipe gestora'],$document['footerLines']);
        self::assertSame(2,(int)$document['opening']['linhas_rodape_versao']);
        self::assertSame(1,(int)$document['opening']['versao']);
        self::assertSame(1,(int)$document['opening']['titulo_versao']);
        self::assertSame($openingText,$document['opening']['texto']);
        try{$this->service->saveFooterLines(1,['Texto antigo'],1,4,'ADMIN');self::fail('A versão anterior deveria causar conflito.');}
        catch(HttpException$exception){self::assertSame(409,$exception->status);self::assertSame('VERSION_CONFLICT',$exception->errorCode);}
        $this->service->saveFooterLines(1,['','Equipe gestora'],2,4,'ADMIN');
        self::assertSame(['','Equipe gestora'],$this->service->document(1,4,'ADMIN')['footerLines']);
        $this->service->saveFooterLines(1,[],3,4,'ADMIN');
        self::assertSame([],$this->service->document(1,4,'ADMIN')['footerLines']);
        $this->db->exec("UPDATE periodos_pre_conselho SET status='ENCERRADO' WHERE id=1");
        try{$this->service->saveFooterLines(1,['Fechado'],4,4,'ADMIN');self::fail('Período encerrado deveria bloquear edição.');}
        catch(HttpException$exception){self::assertSame(422,$exception->status);self::assertSame('DOCUMENT_LOCKED',$exception->errorCode);}
    }

    public function testRodapeVariavelEscapaTextoNasDuasFolhasEEditorSoApareceParaAdmin(): void
    {
        $this->service->saveFooterLines(1,['<script>alert(1)</script>',''],1,4,'ADMIN');
        $view=new View(dirname(__DIR__).'/apps/preconselho-web/resources/views');
        $_SERVER['REQUEST_URI']='/documentos/1';
        $_SESSION['user']=['id'=>4,'nome'=>'Administração','perfil'=>'ADMIN'];
        $admin=$view->render('document',['document'=>$this->service->document(1,4,'ADMIN'),'period'=>1,'title'=>'Documento coletivo']);
        self::assertStringContainsString('name="linhas[]"',$admin);
        self::assertStringContainsString('Adicionar linha',$admin);
        $_SESSION['user']=['id'=>1,'nome'=>'Coordenação','perfil'=>'COORDENADOR'];
        $coord=$view->render('document',['document'=>$this->service->document(1,1,'COORDENADOR'),'period'=>1,'title'=>'Documento coletivo']);
        self::assertStringNotContainsString('name="linhas[]"',$coord);
        $_SESSION['user']=['id'=>2,'nome'=>'Professor Um','perfil'=>'PROFESSOR'];
        $teacher=$view->render('document',['document'=>$this->service->document(1,2,'PROFESSOR'),'period'=>1,'title'=>'Documento coletivo']);
        self::assertStringNotContainsString('name="linhas[]"',$teacher);
        self::assertSame(2,substr_count($teacher,'&lt;script&gt;alert(1)&lt;/script&gt;'));
        self::assertStringNotContainsString('<script>alert(1)</script>',$teacher);
    }

    public function testSalvarLinhasDoRodapeExigeCsrfERecebeListaVazia(): void
    {
        $controller=new WebController(new AppRepository($this->db),new View(dirname(__DIR__).'/apps/preconselho-web/resources/views'),new SecretariaApiClient());
        $body=['_csrf'=>Csrf::token(),'linhas'=>['Nova primeira linha','','Nova terceira linha'],'versao'=>1];
        $_SESSION['user']=['id'=>4,'nome'=>'Administração','perfil'=>'ADMIN'];
        try{$controller->saveFooterLines(new Request('POST','/documentos/1/linhas-rodape',[],['_csrf'=>'inválido']+$body,[]),['periodo'=>1]);self::fail('CSRF inválido deveria ser recusado.');}
        catch(HttpException$exception){self::assertSame(419,$exception->status);}
        $controller->saveFooterLines(new Request('POST','/documentos/1/linhas-rodape',[],$body,[]),['periodo'=>1]);
        self::assertSame($body['linhas'],$this->service->document(1,4,'ADMIN')['footerLines']);
        $controller->saveFooterLines(new Request('POST','/documentos/1/linhas-rodape',[],['_csrf'=>$body['_csrf'],'linhas'=>[],'versao'=>2],[]),['periodo'=>1]);
        self::assertSame([],$this->service->document(1,4,'ADMIN')['footerLines']);
    }

    public function testSegundoProfessorInsereNoMeioDoMesmoTextoLivreDaTurma(): void
    {
        $classId=$this->classId(10);
        $first='Gabriel apresentou boa evolução. Bruno precisa de acompanhamento. Rodrigo participa das atividades.';
        $saved=$this->service->saveClass(1,$classId,$first,1,2,'PROFESSOR','127.0.0.1','test');
        self::assertSame(2,$saved['version']);
        $seen=$this->service->document(1,3,'PROFESSOR')['classes'][0];
        self::assertSame($first,$seen['conteudo']);

        $second='Gabriel apresentou boa evolução. Bruno precisa de acompanhamento. Também observei dificuldade de concentração. Rodrigo participa das atividades.';
        $saved=$this->service->saveClass(1,$classId,$second,2,3,'PROFESSOR','127.0.0.1','test');
        self::assertSame(3,$saved['version']);
        self::assertSame($second,(string)$this->db->query("SELECT conteudo FROM documento_turmas WHERE id=$classId")->fetchColumn());
        self::assertLessThan(strpos($second,'Rodrigo'),strpos($second,'Também observei'));

        $third=str_replace('boa evolução','excelente evolução',$second);
        $saved=$this->service->saveClass(1,$classId,$third,3,2,'PROFESSOR','127.0.0.1','test',[['start'=>mb_strpos($second,'boa'),'delete'=>3,'insert'=>'excelente']]);
        self::assertSame(4,$saved['version']);
        self::assertSame($third,(string)$this->db->query("SELECT conteudo FROM documento_turmas WHERE id=$classId")->fetchColumn());

        $history=$this->db->query("SELECT autor_usuario_id,texto_inserido FROM documento_turma_edicoes WHERE documento_turma_id=$classId ORDER BY id")->fetchAll();
        self::assertSame(2,(int)$history[0]['autor_usuario_id']);
        self::assertSame($first,$history[0]['texto_inserido']);
        self::assertSame(3,(int)$history[1]['autor_usuario_id']);
        self::assertSame('Também observei dificuldade de concentração. ',$history[1]['texto_inserido']);
        self::assertSame(2,(int)$history[2]['autor_usuario_id']);
        self::assertSame('excelente',$history[2]['texto_inserido']);
    }

    public function testProfessorNaoPodeApagarTrechoEscritoPorOutroProfessor(): void
    {
        $classId=$this->classId(10);
        $original='Gabriel evoluiu. Bruno precisa de apoio.';
        $this->service->saveClass(1,$classId,$original,1,2,'PROFESSOR','127.0.0.1','test');
        $start=(int)mb_strpos($original,'Bruno');$length=mb_strlen('Bruno precisa de apoio.');
        try{$this->service->saveClass(1,$classId,'Gabriel evoluiu. ',2,3,'PROFESSOR','127.0.0.1','test',[['start'=>$start,'delete'=>$length,'insert'=>'']]);self::fail('Um professor não deveria apagar o trecho de outro.');}
        catch(HttpException$exception){self::assertSame(422,$exception->status);self::assertSame('FOREIGN_TEXT_PROTECTED',$exception->errorCode);}
        self::assertSame($original,(string)$this->db->query("SELECT conteudo FROM documento_turmas WHERE id=$classId")->fetchColumn());
    }

    public function testConflitoImpedeSobrescreverAtualizacaoDeOutraSessao(): void
    {
        $classId=$this->classId(10);
        $this->service->saveClass(1,$classId,'Primeiro texto.',1,2,'PROFESSOR','127.0.0.1','test');
        try{$this->service->saveClass(1,$classId,'Texto de uma tela antiga.',1,3,'PROFESSOR','127.0.0.1','test');self::fail('A versão antiga não deveria ser aceita.');}
        catch(HttpException$exception){self::assertSame(409,$exception->status);}
    }

    public function testBloqueioTemporarioImpedeDoisUsuariosDeEditaremAMesmaTurma(): void
    {
        $classId=$this->classId(10);
        $first=$this->service->acquireClassLock(1,$classId,2,'PROFESSOR');
        self::assertTrue($first['acquired']);self::assertNotEmpty($first['token']);
        $second=$this->service->acquireClassLock(1,$classId,3,'PROFESSOR');
        self::assertFalse($second['acquired']);self::assertSame('Professor Um',$second['locked_by']);
        try{$this->service->saveClass(1,$classId,'Texto.',1,2,'PROFESSOR','127.0.0.1','test',[],'token-incorreto');self::fail('Um token inválido não deveria salvar.');}
        catch(HttpException$exception){self::assertSame(423,$exception->status);}
        $this->service->saveClass(1,$classId,'Texto.',1,2,'PROFESSOR','127.0.0.1','test',[],$first['token']);
        $this->service->releaseClassLock(1,$classId,2,$first['token']);
        $released=$this->service->acquireClassLock(1,$classId,3,'PROFESSOR');
        self::assertTrue($released['acquired']);
        $this->db->exec("UPDATE documento_turma_bloqueios SET expira_em='2000-01-01 00:00:00' WHERE documento_turma_id=$classId");
        $afterExpiration=$this->service->acquireClassLock(1,$classId,2,'PROFESSOR');
        self::assertTrue($afterExpiration['acquired']);
    }

    public function testCoordenacaoEAdministracaoPodemEscreverEmQualquerTurma(): void
    {
        $classId=$this->classId(20);
        $coordLock=$this->service->acquireClassLock(1,$classId,1,'COORDENADOR');
        $this->service->saveClass(1,$classId,'Registro da coordenação.',1,1,'COORDENADOR','127.0.0.1','test',[],$coordLock['token']);
        $this->service->releaseClassLock(1,$classId,1,$coordLock['token']);
        $adminLock=$this->service->acquireClassLock(1,$classId,4,'ADMIN');
        $replacement='Registro revisado pela administração.';
        $this->service->saveClass(1,$classId,$replacement,2,4,'ADMIN','127.0.0.1','test',[['start'=>0,'delete'=>mb_strlen('Registro da coordenação.'),'insert'=>$replacement]],$adminLock['token']);
        self::assertSame($replacement,(string)$this->db->query("SELECT conteudo FROM documento_turmas WHERE id=$classId")->fetchColumn());
        self::assertSame([4],array_map('intval',$this->db->query("SELECT DISTINCT autor_usuario_id FROM documento_turma_segmentos WHERE documento_turma_id=$classId ORDER BY autor_usuario_id")->fetchAll(PDO::FETCH_COLUMN)));
    }

    public function testFinalizacaoEIndividualPorProfessorETurma(): void
    {
        $classId=$this->classId(10);
        $this->service->saveClass(1,$classId,'Registro coletivo iniciado.',1,2,'PROFESSOR','127.0.0.1','test');
        $this->service->finalizeClass(1,$classId,2,'PROFESSOR',true,'127.0.0.1','test');
        $rows=$this->db->query("SELECT professor_usuario_id,finalizado FROM documento_turma_professores WHERE documento_turma_id=$classId ORDER BY professor_usuario_id")->fetchAll();
        self::assertSame([['professor_usuario_id'=>2,'finalizado'=>1],['professor_usuario_id'=>3,'finalizado'=>0]],$rows);
        self::assertSame(1,(int)$this->db->query("SELECT COUNT(*) FROM auditoria WHERE acao='FINALIZAR_TURMA'")->fetchColumn());
        try{$this->service->finalizeClass(1,$classId,2,'PROFESSOR',false,'127.0.0.1','test');self::fail('O próprio professor não deveria reabrir a participação.');}
        catch(HttpException$exception){self::assertSame(403,$exception->status);}
        try{$this->service->saveClass(1,$classId,'Registro coletivo concluído.',2,2,'PROFESSOR','127.0.0.1','test',[['start'=>18,'delete'=>8,'insert'=>'concluído']]);self::fail('A edição deveria permanecer bloqueada após finalizar.');}
        catch(HttpException$exception){self::assertSame(422,$exception->status);}
        $this->service->reopenParticipation(1,$classId,2,1,'COORDENADOR','127.0.0.1','test');
        $this->service->saveClass(1,$classId,'Registro coletivo concluído.',2,2,'PROFESSOR','127.0.0.1','test',[['start'=>18,'delete'=>8,'insert'=>'concluído']]);
        self::assertSame('Registro coletivo concluído.',(string)$this->db->query("SELECT conteudo FROM documento_turmas WHERE id=$classId")->fetchColumn());
        self::assertSame(1,(int)$this->db->query("SELECT COUNT(*) FROM auditoria WHERE acao='LIBERAR_REEDICAO_TURMA'")->fetchColumn());
    }

    public function testConsultaDeEdicaoRefleteReaberturaSomenteParaOProfessorLiberado(): void
    {
        $classId=$this->classId(10);
        $otherClassId=$this->classId(20);
        $this->service->saveClass(1,$classId,'Registro coletivo.',1,2,'PROFESSOR','127.0.0.1','test');
        $this->service->finalizeClass(1,$classId,2,'PROFESSOR',true,'127.0.0.1','test');
        $this->service->finalizeParticipation(1,$classId,3,4,'ADMIN','127.0.0.1','test');
        $web=new WebController(new AppRepository($this->db),new View(dirname(__DIR__).'/apps/preconselho-web/resources/views'),new SecretariaApiClient());
        $request=new Request('GET','/documentos/1/turmas-editaveis',[],[],[]);
        $params=['periodo'=>'1'];
        $_SESSION['user']=['id'=>2,'nome'=>'Professor Um','perfil'=>'PROFESSOR'];
        try{
            $before=$web->editableClassIds($request,$params);
            self::assertSame(['turmas'=>[$otherClassId]],json_decode($before->body,true,512,JSON_THROW_ON_ERROR));
            self::assertSame('no-store',$before->headers['Cache-Control']);

            $this->service->reopenParticipation(1,$classId,2,1,'COORDENADOR','127.0.0.1','test');
            $after=$web->editableClassIds($request,$params);
            self::assertSame(['turmas'=>[$classId,$otherClassId]],json_decode($after->body,true,512,JSON_THROW_ON_ERROR));

            $_SESSION['user']['id']=3;
            self::assertSame('{"turmas":[]}',$web->editableClassIds($request,$params)->body);
            $_SESSION['user']['id']=2;
            $this->db->exec("UPDATE periodos_pre_conselho SET status='ENCERRADO' WHERE id=1");
            self::assertSame('{"turmas":[]}',$web->editableClassIds($request,$params)->body);
        }finally{unset($_SESSION['user']);}
    }

    public function testAdministradorFinalizaProfessorPendenteSemTextoERegistraResponsavel(): void
    {
        $classId=$this->classId(10);
        $lock=$this->service->acquireClassLock(1,$classId,3,'PROFESSOR');
        self::assertTrue($lock['acquired']);

        $this->service->finalizeParticipation(1,$classId,3,4,'ADMIN','127.0.0.1','test');
        $rows=$this->db->query("SELECT professor_usuario_id,finalizado,finalizado_em,finalizado_por_admin_id FROM documento_turma_professores WHERE documento_turma_id=$classId ORDER BY professor_usuario_id")->fetchAll();
        self::assertSame(0,(int)$rows[0]['finalizado']);
        self::assertNull($rows[0]['finalizado_em']);
        self::assertNull($rows[0]['finalizado_por_admin_id']);
        self::assertSame(3,(int)$rows[1]['professor_usuario_id']);
        self::assertSame(1,(int)$rows[1]['finalizado']);
        self::assertNotEmpty($rows[1]['finalizado_em']);
        self::assertSame(4,(int)$rows[1]['finalizado_por_admin_id']);
        self::assertSame(0,(int)$this->db->query("SELECT COUNT(*) FROM documento_turma_bloqueios WHERE documento_turma_id=$classId AND usuario_id=3")->fetchColumn());

        $audit=$this->db->query("SELECT usuario_id,dados_novos FROM auditoria WHERE acao='FINALIZAR_PARTICIPACAO_TURMA' ORDER BY id DESC LIMIT 1")->fetch();
        self::assertSame(4,(int)$audit['usuario_id']);
        $changes=json_decode($audit['dados_novos'],true,512,JSON_THROW_ON_ERROR);
        self::assertSame(3,(int)$changes['professor_usuario_id']);
        self::assertTrue($changes['finalizado']);

        try{$this->service->collaborationState(1,$classId,3,'PROFESSOR');self::fail('Professor finalizado pela administração não pode editar.');}
        catch(HttpException$exception){self::assertSame('CLASS_FINALIZED',$exception->errorCode);}
        try{$this->service->saveClass(1,$classId,'Texto enviado após a finalização.',0,3,'PROFESSOR','127.0.0.1','test');self::fail('Gravação tardia do professor finalizado deve ser recusada.');}
        catch(HttpException$exception){self::assertSame('CLASS_FINALIZED',$exception->errorCode);}
        $this->service->reopenParticipation(1,$classId,3,1,'COORDENADOR','127.0.0.1','test');
        $reopened=$this->db->query("SELECT finalizado,finalizado_em,finalizado_por_admin_id FROM documento_turma_professores WHERE documento_turma_id=$classId AND professor_usuario_id=3")->fetch();
        self::assertSame(0,(int)$reopened['finalizado']);
        self::assertNull($reopened['finalizado_em']);
        self::assertNull($reopened['finalizado_por_admin_id']);
        self::assertSame($classId,$this->service->collaborationState(1,$classId,3,'PROFESSOR')['class']);
    }

    public function testFinalizacaoAdministrativaRecusaOutrosPerfisEAlvosInvalidos(): void
    {
        $classId=$this->classId(10);
        foreach([[1,'COORDENADOR'],[2,'PROFESSOR']] as [$actorId,$role]){
            try{$this->service->finalizeParticipation(1,$classId,3,$actorId,$role,'127.0.0.1','test');self::fail('Somente ADMIN pode finalizar a participação de outro professor.');}
            catch(HttpException$exception){self::assertSame(403,$exception->status);}
        }
        foreach([[2,$classId,3],[1,$this->classId(20),3],[1,$classId,999]] as [$periodId,$targetClassId,$teacherId]){
            try{$this->service->finalizeParticipation($periodId,$targetClassId,$teacherId,4,'ADMIN','127.0.0.1','test');self::fail('Participação fora da turma e período deve ser recusada.');}
            catch(HttpException$exception){self::assertSame(404,$exception->status);}
        }
        self::assertSame(0,(int)$this->db->query("SELECT COUNT(*) FROM documento_turma_professores WHERE finalizado=1")->fetchColumn());
        self::assertSame(0,(int)$this->db->query("SELECT COUNT(*) FROM auditoria WHERE acao='FINALIZAR_PARTICIPACAO_TURMA'")->fetchColumn());
    }

    public function testFinalizacaoAdministrativaRecusaPeriodoEncerradoEProfessorJaFinalizado(): void
    {
        $classId=$this->classId(10);
        $this->db->exec("UPDATE periodos_pre_conselho SET status='ENCERRADO' WHERE id=1");
        try{$this->service->finalizeParticipation(1,$classId,3,4,'ADMIN','127.0.0.1','test');self::fail('Período encerrado não deve aceitar finalização.');}
        catch(HttpException$exception){self::assertSame(422,$exception->status);}
        $this->db->exec("UPDATE periodos_pre_conselho SET status='ABERTO' WHERE id=1");
        $this->service->finalizeParticipation(1,$classId,3,4,'ADMIN','127.0.0.1','test');
        try{$this->service->finalizeParticipation(1,$classId,3,4,'ADMIN','127.0.0.1','test');self::fail('Professor já finalizado não deve produzir nova finalização.');}
        catch(HttpException$exception){self::assertSame(409,$exception->status);}
        self::assertSame(1,(int)$this->db->query("SELECT COUNT(*) FROM auditoria WHERE acao='FINALIZAR_PARTICIPACAO_TURMA'")->fetchColumn());
    }

    public function testEstadoColaborativoRespeitaVinculoEFinalizacaoDoProfessor(): void
    {
        $classId=$this->classId(10);
        $state=$this->service->collaborationState(1,$classId,2,'PROFESSOR');
        self::assertSame($classId,$state['class']);
        self::assertSame(1,$state['version']);
        self::assertSame('',$state['content']);
        try{$this->service->collaborationState(1,$this->classId(20),3,'PROFESSOR');self::fail('Professor sem vínculo não deveria abrir a colaboração.');}
        catch(HttpException$exception){self::assertSame(403,$exception->status);}
        $this->service->saveClass(1,$classId,'Participação concluída.',1,2,'PROFESSOR','127.0.0.1','test');
        $this->service->finalizeClass(1,$classId,2,'PROFESSOR',true,'127.0.0.1','test');
        try{$this->service->collaborationState(1,$classId,2,'PROFESSOR');self::fail('Professor finalizado não deveria reabrir o editor colaborativo.');}
        catch(HttpException$exception){self::assertSame('CLASS_FINALIZED',$exception->errorCode);}
        self::assertSame('Participação concluída.',$this->service->collaborationState(1,$classId,1,'COORDENADOR')['content']);
    }

    public function testProfessorNaoEditaTurmaEmQueNaoLeciona(): void
    {
        $this->expectException(HttpException::class);
        $this->service->saveClass(1,$this->classId(20),'Tentativa',1,3,'PROFESSOR','127.0.0.1','test');
    }

    public function testTelaTemUmUnicoTextoLivrePorTurmaVinculadaEBlocosRecolhidos(): void
    {
        $classId=$this->classId(10);
        $this->service->saveClass(1,$classId,'Bruno precisa de acompanhamento.',1,2,'PROFESSOR','127.0.0.1','test');
        $_SESSION['user']=['id'=>3,'nome'=>'Professor Dois','perfil'=>'PROFESSOR'];$_SERVER['REQUEST_URI']='/documentos/1';
        $view=new View(dirname(__DIR__).'/apps/preconselho-web/resources/views');
        $html=$view->render('document',['document'=>$this->service->document(1,3,'PROFESSOR'),'period'=>1,'title'=>'Documento coletivo']);
        self::assertStringContainsString('1º Ano - Ensino Fundamental',$html);
        self::assertStringContainsString('2º Ano - Ensino Fundamental',$html);
        self::assertSame(1,substr_count($html,'data-shared-content'));
        self::assertStringContainsString('Texto coletivo da turma',$html);
        self::assertStringNotContainsString('Acompanhamento das finalizações',$html);
        self::assertStringContainsString('>Finalizar minha participação</button>',$html);
        self::assertStringContainsString('Autoria dos trechos atuais',$html);
        self::assertStringContainsString('<details id="turma-',$html);
        self::assertStringNotContainsString('<details id="turma-1" open',$html);
        self::assertStringNotContainsString('Adicionar outro aluno',$html);
        self::assertStringNotContainsString('data-student-group',$html);
    }

    public function testTelaEmiteCredencialColaborativaSomenteParaTurmaEditavel(): void
    {
        $secret='0123456789abcdef0123456789abcdef0123456789abcdef';
        putenv('COLLABORATION_SECRET='.$secret);putenv('COLLABORATION_WS_URL=ws://127.0.0.1:1234');
        try{
            $_SESSION['user']=['id'=>3,'nome'=>'Professor Dois','perfil'=>'PROFESSOR'];$_SERVER['REQUEST_URI']='/documentos/1';
            $view=new View(dirname(__DIR__).'/apps/preconselho-web/resources/views');
            $html=$view->render('document',['document'=>$this->service->document(1,3,'PROFESSOR'),'period'=>1,'title'=>'Documento coletivo']);
            self::assertSame(1,substr_count($html,'data-collaboration-token='));
            self::assertStringContainsString('data-collaboration-document="council:1:'.$this->classId(10).'"',$html);
            self::assertStringContainsString('Edição simultânea ativada',$html);
            preg_match('/data-collaboration-token="([^"]+)"/',$html,$matches);
            $claims=\PreConselho\Support\CollaborationToken::verify(html_entity_decode($matches[1]??'',ENT_QUOTES|ENT_HTML5,'UTF-8'),$secret);
            self::assertSame(3,$claims['sub']);self::assertSame('PROFESSOR',$claims['role']);
        }finally{putenv('COLLABORATION_SECRET');putenv('COLLABORATION_WS_URL');}
    }

    public function testBotaoDeFinalizacaoAdministrativaApareceApenasParaProfessorPendente(): void
    {
        $classId=$this->classId(10);
        $action='/documentos/1/turmas/'.$classId.'/professores/3/finalizar';
        $view=new View(dirname(__DIR__).'/apps/preconselho-web/resources/views');
        $_SERVER['REQUEST_URI']='/documentos/1';

        $_SESSION['user']=['id'=>4,'nome'=>'Administração','perfil'=>'ADMIN'];
        $admin=$view->render('document',['document'=>$this->service->document(1,4,'ADMIN'),'period'=>1,'title'=>'Documento coletivo']);
        self::assertStringContainsString('action="'.$action.'"',$admin);
        self::assertStringContainsString('>Finalizar participação</button>',$admin);

        $_SESSION['user']=['id'=>1,'nome'=>'Coordenação','perfil'=>'COORDENADOR'];
        $coordination=$view->render('document',['document'=>$this->service->document(1,1,'COORDENADOR'),'period'=>1,'title'=>'Documento coletivo']);
        self::assertStringNotContainsString('action="'.$action.'"',$coordination);

        $_SESSION['user']=['id'=>3,'nome'=>'Professor Dois','perfil'=>'PROFESSOR'];
        $teacher=$view->render('document',['document'=>$this->service->document(1,3,'PROFESSOR'),'period'=>1,'title'=>'Documento coletivo']);
        self::assertStringNotContainsString('action="'.$action.'"',$teacher);

        $this->service->finalizeParticipation(1,$classId,3,4,'ADMIN','127.0.0.1','test');
        $_SESSION['user']=['id'=>4,'nome'=>'Administração','perfil'=>'ADMIN'];
        $finished=$view->render('document',['document'=>$this->service->document(1,4,'ADMIN'),'period'=>1,'title'=>'Documento coletivo']);
        self::assertStringNotContainsString('action="'.$action.'"',$finished);
        self::assertStringContainsString('Finalizado pela administração · Administração',$finished);

        $this->db->exec("UPDATE periodos_pre_conselho SET status='ENCERRADO' WHERE id=1");
        $closed=$view->render('document',['document'=>$this->service->document(1,4,'ADMIN'),'period'=>1,'title'=>'Documento coletivo']);
        self::assertStringNotContainsString('/professores/2/finalizar"',$closed);
    }

    public function testFinalizarProfessorPeloControllerExigeCsrfERedirecionaParaTurma(): void
    {
        $classId=$this->classId(10);
        $_SESSION['user']=['id'=>4,'nome'=>'Administração','perfil'=>'ADMIN'];
        $controller=new WebController(new AppRepository($this->db),new View(dirname(__DIR__).'/apps/preconselho-web/resources/views'),new SecretariaApiClient());
        $params=['periodo'=>1,'turma'=>$classId,'professor'=>3];
        $path='/documentos/1/turmas/'.$classId.'/professores/3/finalizar';
        try{$controller->finalizeClassParticipation(new Request('POST',$path,[],['_csrf'=>'inválido'],[]),$params);self::fail('CSRF inválido deveria ser recusado.');}
        catch(HttpException$exception){self::assertSame(419,$exception->status);}
        self::assertSame(0,(int)$this->db->query("SELECT finalizado FROM documento_turma_professores WHERE documento_turma_id=$classId AND professor_usuario_id=3")->fetchColumn());

        $response=$controller->finalizeClassParticipation(new Request('POST',$path,[],['_csrf'=>Csrf::token()],[]),$params);
        self::assertSame(302,$response->status);
        self::assertSame('/documentos/1#turma-'.$classId,$response->headers['Location']);
        self::assertSame(1,(int)$this->db->query("SELECT finalizado FROM documento_turma_professores WHERE documento_turma_id=$classId AND professor_usuario_id=3")->fetchColumn());
    }

    public function testAdministracaoVeTextoFinalEHistoricoDeAutoriaSemEditarTurma(): void
    {
        $classId=$this->classId(10);
        $this->service->saveClass(1,$classId,'Os estudantes avançaram nas aprendizagens.',1,2,'PROFESSOR','127.0.0.1','test');
        $_SESSION['user']=['id'=>1,'nome'=>'Administração','perfil'=>'ADMIN'];$_SERVER['REQUEST_URI']='/documentos/1';
        $view=new View(dirname(__DIR__).'/apps/preconselho-web/resources/views');
        $html=$view->render('document',['document'=>$this->service->document(1,1,'ADMIN'),'period'=>1,'title'=>'Documento coletivo']);
        self::assertStringContainsString('data-opening-content',$html);
        self::assertStringContainsString('Os estudantes avançaram nas aprendizagens.',$html);
        self::assertStringNotContainsString('1º Ano - Ensino Fundamental: Os estudantes avançaram nas aprendizagens.',$html);
        self::assertStringContainsString('Professor Um',$html);
        self::assertStringContainsString('Autoria dos trechos atuais',$html);
        self::assertStringContainsString('Os estudantes avançaram nas aprendizagens.',$html);
        self::assertSame(2,substr_count($html,'data-shared-content'));
        self::assertStringContainsString('Você pode escrever nesta turma sem precisar de vínculo.',$html);
        self::assertSame(1,substr_count($html,'data-final-narrative'));
        self::assertStringContainsString('Acompanhamento das finalizações',$html);
        self::assertStringContainsString('Quem ainda precisa finalizar',$html);
        self::assertStringContainsString('Pendente em 2 turma(s)',$html);
        self::assertStringContainsString('Faltam: Professor Dois, Professor Um',$html);
        self::assertStringContainsString('has-pending',$html);
    }

    public function testGestaoVeTurmasConcluidasComDestaqueEConfirmacaoGeral(): void
    {
        $first=$this->classId(10);$second=$this->classId(20);
        $this->service->saveClass(1,$first,'Relato coletivo do primeiro ano.',1,2,'PROFESSOR','127.0.0.1','test');
        $this->service->saveClass(1,$second,'Relato coletivo do segundo ano.',1,2,'PROFESSOR','127.0.0.1','test');
        $this->service->finalizeClass(1,$first,2,'PROFESSOR',true,'127.0.0.1','test');
        $this->service->finalizeClass(1,$first,3,'PROFESSOR',true,'127.0.0.1','test');
        $this->service->finalizeClass(1,$second,2,'PROFESSOR',true,'127.0.0.1','test');
        $_SESSION['user']=['id'=>4,'nome'=>'Administração','perfil'=>'ADMIN'];$_SERVER['REQUEST_URI']='/documentos/1';
        $view=new View(dirname(__DIR__).'/apps/preconselho-web/resources/views');
        $html=$view->render('document',['document'=>$this->service->document(1,4,'ADMIN'),'period'=>1,'title'=>'Documento coletivo']);
        self::assertStringContainsString('2 turmas concluídas',$html);
        self::assertStringContainsString('Todos os professores finalizaram.',$html);
        self::assertSame(2,substr_count($html,'is-complete'));
        self::assertSame(2,substr_count($html,'Turma concluída'));
        self::assertStringNotContainsString('Quem ainda precisa finalizar',$html);
        $css=(string)file_get_contents(dirname(__DIR__).'/apps/preconselho-web/public/assets/app.css');
        self::assertStringContainsString('.shared-class-section.is-complete',$css);
    }

    public function testTextoFinalUneTurmasSemQuebraAutomaticaEPreservaQuebraDigitada(): void
    {
        $first=$this->classId(10);$second=$this->classId(20);
        $this->service->saveClass(1,$first,"Relato do primeiro ano.\nContinuação digitada pelo professor.",1,2,'PROFESSOR','127.0.0.1','test');
        $this->service->saveClass(1,$second,'Relato do segundo ano.',1,2,'PROFESSOR','127.0.0.1','test');
        $_SESSION['user']=['id'=>4,'nome'=>'Administração','perfil'=>'ADMIN'];$_SERVER['REQUEST_URI']='/documentos/1';
        $view=new View(dirname(__DIR__).'/apps/preconselho-web/resources/views');
        $html=$view->render('document',['document'=>$this->service->document(1,4,'ADMIN'),'period'=>1,'title'=>'Documento coletivo']);
        $expected="Relato do primeiro ano.\nContinuação digitada pelo professor. Relato do segundo ano.";
        self::assertStringContainsString($expected,$html);
        self::assertStringNotContainsString("Continuação digitada pelo professor.\n\nRelato do segundo ano.",$html);
        self::assertStringNotContainsString('1º Ano - Ensino Fundamental: Relato do primeiro ano.',$html);
        $css=(string)file_get_contents(dirname(__DIR__).'/apps/preconselho-web/public/assets/app.css');
        self::assertStringContainsString('padding:10mm 12mm!important',$css);
        self::assertStringContainsString('white-space:pre-line',$css);
    }

    public function testPaineisResumemFinalizacoesDoProfessorEDaCoordenacao(): void
    {
        $classId=$this->classId(10);
        $this->service->saveClass(1,$classId,'Registro coletivo.',1,2,'PROFESSOR','127.0.0.1','test');
        $this->service->finalizeClass(1,$classId,2,'PROFESSOR',true,'127.0.0.1','test');
        $teacher=$this->service->summaries(2,'PROFESSOR')[0];$coordination=$this->service->summaries(1,'COORDENADOR')[0];
        self::assertSame(2,(int)$teacher['minhas_turmas']);self::assertSame(1,(int)$teacher['finalizadas']);
        self::assertSame(3,(int)$coordination['contribuicoes']);self::assertSame(1,(int)$coordination['finalizadas']);
    }

    private function classId(int $externalId): int
    {
        $statement=$this->db->prepare('SELECT id FROM documento_turmas WHERE turma_externa_id=:id');$statement->execute([':id'=>$externalId]);return(int)$statement->fetchColumn();
    }
}
