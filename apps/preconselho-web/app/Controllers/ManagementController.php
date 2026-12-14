<?php declare(strict_types=1);
namespace PreConselho\Controllers;

use PreConselho\Integration\SecretariaApiClient;
use PreConselho\Repositories\AppRepository;
use PreConselho\Services\{ActiveProfileService,AdminDeletionService,ReportService};
use PreConselho\Support\{Cpf,Csrf};
use Shared\Exceptions\HttpException;
use Shared\Http\{Request,Response};
use Shared\Support\View;

final class ManagementController
{
    public function __construct(private readonly AppRepository $repository, private readonly SecretariaApiClient $api, private readonly View $view) {}

    public function toggleUser(Request $request, array $params): Response
    {
        Csrf::verify($request->body['_csrf'] ?? null);$id=(int)$params['id'];
        if ($id === (int)$_SESSION['user']['id']) throw new HttpException(422,'SELF_DEACTIVATION','Você não pode desativar o próprio usuário.');
        $before=$this->repository->user($id)??throw new HttpException(404,'USER_NOT_FOUND','Usuário não encontrado.');$active=(int)!((bool)$before['ativo']);
        $this->repository->db->beginTransaction();
        try{$this->repository->db->prepare('UPDATE usuarios SET ativo=:ativo,versao_perfil=versao_perfil+1,atualizado_em=CURRENT_TIMESTAMP WHERE id=:id')->execute([':ativo'=>$active,':id'=>$id]);$this->repository->db->prepare('UPDATE professores SET ativo=:ativo,atualizado_em=CURRENT_TIMESTAMP WHERE usuario_id=:id')->execute([':ativo'=>$active,':id'=>$id]);$this->repository->audit($_SESSION['user']['id'],$active?'ATIVAR':'DESATIVAR','usuarios',$id,['ativo'=>$before['ativo']],['ativo'=>$active],$request->ip(),$request->header('User-Agent')??'');$this->repository->db->commit();}catch(\Throwable$e){if($this->repository->db->inTransaction())$this->repository->db->rollBack();throw$e;}
        return Response::redirect('/admin#usuarios');
    }

    public function reopen(Request $request, array $params): Response
    { Csrf::verify($request->body['_csrf']??null);(new ReportService($this->repository,$this->api))->reopen((int)$params['id'],(string)($request->body['justificativa']??''),$_SESSION['user']['id'],$request->ip(),$request->header('User-Agent')??'');return Response::redirect('/relatorios/'.$params['id']); }

    public function deleteDiscipline(Request $request, array $params): Response
    {
        Csrf::verify($request->body['_csrf']??null);(new AdminDeletionService($this->repository))->deleteDiscipline((int)$params['id'],(int)$_SESSION['user']['id'],$request->ip(),$request->header('User-Agent')??'');$_SESSION['flash']='Disciplina e dados relacionados excluídos.';return Response::redirect('/admin#disciplinas');
    }

    public function deleteReport(Request $request, array $params): Response
    {
        Csrf::verify($request->body['_csrf']??null);(new AdminDeletionService($this->repository))->deleteReport((int)$params['id'],(int)$_SESSION['user']['id'],$request->ip(),$request->header('User-Agent')??'');$_SESSION['flash']='Relatório excluído.';return Response::redirect('/conselho');
    }

    public function deletePeriod(Request $request, array $params): Response
    {
        Csrf::verify($request->body['_csrf']??null);(new AdminDeletionService($this->repository))->deletePeriod((int)$params['id'],(int)$_SESSION['user']['id'],$request->ip(),$request->header('User-Agent')??'');$_SESSION['flash']='Período e relatórios relacionados excluídos.';return Response::redirect('/admin#periodos');
    }

    public function deleteBinding(Request $request, array $params): Response
    {
        Csrf::verify($request->body['_csrf']??null);(new AdminDeletionService($this->repository))->deleteBinding((int)$params['id'],(int)$_SESSION['user']['id'],$request->ip(),$request->header('User-Agent')??'');$_SESSION['flash']='Vínculo de turma excluído.';return Response::redirect('/admin#vinculos');
    }

    public function deleteProfessorBindings(Request $request,array $params): Response
    {
        Csrf::verify($request->body['_csrf']??null);$count=(new AdminDeletionService($this->repository))->deleteProfessorBindings((int)$params['id'],(int)$_SESSION['user']['id'],$request->ip(),$request->header('User-Agent')??'');$_SESSION['flash']=$count.' vínculo(s) do professor excluído(s). Os documentos já criados foram preservados.';return Response::redirect('/admin#vinculos');
    }

    public function editUser(Request $request, array $params): Response
    {
        Csrf::verify($request->body['_csrf']??null);
        $id=(int)$params['id'];
        $statement=$this->repository->db->prepare('SELECT id,nome,cpf,perfil,ativo,acesso_duplo FROM usuarios WHERE id=:id AND excluido_em IS NULL');
        $statement->execute([':id'=>$id]);
        $before=$statement->fetch()?:throw new HttpException(404,'USER_NOT_FOUND','Usuário não encontrado.');
        $name=trim((string)($request->body['nome']??''));
        $cpf=Cpf::normalize($request->body['cpf']??'');
        $access=$request->body['perfil']??null;
        $dual=$access==='PROFESSOR_ADMIN';
        $role=$dual?'ADMIN':$access;
        if($name===''||mb_strlen($name)>150||!Cpf::isValid($cpf)||!in_array($role,['ADMIN','COORDENADOR','PROFESSOR'],true))throw new HttpException(422,'VALIDATION_ERROR','Confira o nome, o CPF e o tipo de acesso.');
        if($id===(int)$_SESSION['user']['id']&&$role!=='ADMIN')throw new HttpException(422,'SELF_ROLE_CHANGE','Você não pode remover o próprio acesso administrativo.');
        $this->repository->db->beginTransaction();
        try{
            if($role==='ADMIN'&&!$dual&&$this->repository->professorByUser($id)!==null){
                $check=$this->repository->db->prepare('SELECT COUNT(*) FROM vinculos_professor_turma v JOIN professores p ON p.id=v.professor_id WHERE p.usuario_id=:id');$check->execute([':id'=>$id]);
                if((int)$check->fetchColumn()>0)throw new HttpException(422,'PROFESSOR_IN_USE','O perfil não pode ser alterado porque este professor possui vínculos.');
                $this->repository->db->prepare('UPDATE professores SET ativo=0,atualizado_em=CURRENT_TIMESTAMP WHERE usuario_id=:id')->execute([':id'=>$id]);
            }
            if($role==='PROFESSOR'||$dual)$this->repository->db->prepare('INSERT INTO professores(usuario_id,ativo)VALUES(:id,:ativo) ON CONFLICT(usuario_id) DO UPDATE SET ativo=excluded.ativo,atualizado_em=CURRENT_TIMESTAMP')->execute([':id'=>$id,':ativo'=>(int)$before['ativo']]);
            $update=$this->repository->db->prepare('UPDATE usuarios SET nome=:nome,cpf=:cpf,versao_perfil=versao_perfil+CASE WHEN perfil<>:perfil OR acesso_duplo<>:duplo THEN 1 ELSE 0 END,perfil=:perfil,acesso_duplo=:duplo,alterar_senha=0,atualizado_em=CURRENT_TIMESTAMP WHERE id=:id');
            $update->execute([':nome'=>$name,':cpf'=>$cpf,':perfil'=>$role,':duplo'=>(int)$dual,':id'=>$id]);
            if($dual&&!(bool)$before['acesso_duplo'])$this->repository->db->prepare('DELETE FROM sessoes_persistentes_professor WHERE usuario_id=:id')->execute([':id'=>$id]);
            $after=['nome'=>$name,'cpf'=>Cpf::format($cpf),'perfil'=>$role,'acesso_duplo'=>(int)$dual];
            $this->repository->audit($_SESSION['user']['id'],'EDITAR','usuarios',$id,$before,$after,$request->ip(),$request->header('User-Agent')??'');
            $this->repository->db->commit();
        }catch(\PDOException$e){if($this->repository->db->inTransaction())$this->repository->db->rollBack();if($e->getCode()==='23000')throw new HttpException(422,'CPF_IN_USE','Este CPF já está sendo utilizado.');throw$e;}
        catch(\Throwable$e){if($this->repository->db->inTransaction())$this->repository->db->rollBack();throw$e;}
        if($id===(int)$_SESSION['user']['id']){
            $user=(new ActiveProfileService($this->repository))->refresh($_SESSION['user']);
            if($user!==null)$_SESSION['user']=array_replace($user,['perfil'=>'ADMIN','alterar_senha'=>0]);
        }
        $_SESSION['flash']='Usuário atualizado com sucesso.';
        return Response::redirect('/admin#usuarios');
    }

    public function deleteUser(Request $request, array $params): Response
    {
        Csrf::verify($request->body['_csrf']??null);$id=(int)$params['id'];if($id===(int)$_SESSION['user']['id'])throw new HttpException(422,'SELF_DELETION','Você não pode excluir o próprio usuário.');$statement=$this->repository->db->prepare('SELECT id,nome,cpf,perfil,ativo FROM usuarios WHERE id=:id AND excluido_em IS NULL');$statement->execute([':id'=>$id]);$before=$statement->fetch()?:throw new HttpException(404,'USER_NOT_FOUND','Usuário não encontrado.');$this->repository->db->beginTransaction();try{$deletedEmail='excluido-'.$id.'-'.time().'@usuario.invalid';$this->repository->db->prepare("UPDATE usuarios SET ativo=0,email=:email,cpf=NULL,excluido_em=CURRENT_TIMESTAMP,atualizado_em=CURRENT_TIMESTAMP WHERE id=:id")->execute([':email'=>$deletedEmail,':id'=>$id]);$this->repository->db->prepare('UPDATE professores SET ativo=0,atualizado_em=CURRENT_TIMESTAMP WHERE usuario_id=:id')->execute([':id'=>$id]);$this->repository->audit($_SESSION['user']['id'],'EXCLUIR','usuarios',$id,$before,null,$request->ip(),$request->header('User-Agent')??'');$this->repository->db->commit();}catch(\Throwable$e){if($this->repository->db->inTransaction())$this->repository->db->rollBack();throw$e;}$_SESSION['flash']='Usuário excluído com sucesso. O histórico foi preservado.';return Response::redirect('/admin#usuarios');
    }

    public function audit(Request $request): Response
    {
        $filters=AppRepository::auditFilters($request->query);
        $result=$this->repository->auditPage($filters,$request->query['pagina']??1);
        $authors=$this->repository->db->query('SELECT DISTINCT a.usuario_id id,u.nome FROM auditoria a LEFT JOIN usuarios u ON u.id=a.usuario_id ORDER BY u.nome,a.usuario_id')->fetchAll();
        $actions=$this->repository->db->query('SELECT DISTINCT acao FROM auditoria ORDER BY acao')->fetchAll(\PDO::FETCH_COLUMN);
        return new Response($this->view->render('audit',$result+compact('filters','authors','actions')+['title'=>'Auditoria']));
    }
}
