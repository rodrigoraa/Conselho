<?php declare(strict_types=1);

namespace PreConselho\Services;

use PreConselho\Repositories\AppRepository;
use Shared\Exceptions\HttpException;

final class ActiveProfileService
{
    public function __construct(private readonly AppRepository $repository) {}

    public function refresh(array $sessionUser): ?array
    {
        $account=$this->repository->activeAccount((int)($sessionUser['id']??0));
        if($account===null)return null;

        $dual=self::isDual($account);
        $version=(int)$account['versao_perfil'];
        $keepAdmin=($sessionUser['versao_perfil']??null)===$version&&($sessionUser['perfil']??null)==='ADMIN';
        return array_replace($sessionUser,[
            'id'=>(int)$account['id'],
            'nome'=>$account['nome'],
            'perfil'=>$dual?($keepAdmin?'ADMIN':'PROFESSOR'):$account['perfil'],
            'acesso_duplo'=>$dual,
            'versao_perfil'=>$version,
        ]);
    }

    public function switch(array $sessionUser, mixed $target, string $ip, string $userAgent): array
    {
        if(!in_array($target,['PROFESSOR','ADMIN'],true))throw new HttpException(422,'INVALID_PROFILE','Escolha um perfil válido.');
        $user=$this->refresh($sessionUser);
        if(empty($user['acesso_duplo']))throw new HttpException(403,'PROFILE_SWITCH_FORBIDDEN','Esta conta não tem acesso aos dois perfis.');
        if($user['perfil']===$target)return $user;

        $db=$this->repository->db;
        $db->beginTransaction();
        try{
            $update=$db->prepare("UPDATE usuarios SET versao_perfil=versao_perfil+1 WHERE id=:id AND versao_perfil=:versao AND ativo=1 AND excluido_em IS NULL AND perfil='ADMIN' AND acesso_duplo=1");
            $update->execute([':id'=>$user['id'],':versao'=>$user['versao_perfil']]);
            if($update->rowCount()!==1)throw new HttpException(409,'PROFILE_CHANGED','O acesso mudou. Recarregue a página e tente novamente.');
            $this->repository->audit($user['id'],'TROCAR_PERFIL','usuarios',$user['id'],['perfil'=>$user['perfil']],['perfil'=>$target],$ip,$userAgent);
            $db->commit();
        }catch(\Throwable $exception){
            if($db->inTransaction())$db->rollBack();
            throw $exception;
        }

        $user['perfil']=$target;
        $user['versao_perfil']++;
        return $user;
    }

    public function allowsCollaboration(int $userId, string $role, int $version): bool
    {
        $account=$this->repository->activeAccount($userId);
        return $account!==null&&(int)$account['versao_perfil']===$version
            &&($account['perfil']===$role||(self::isDual($account)&&$role==='PROFESSOR'));
    }

    private static function isDual(array $account): bool
    {
        return $account['perfil']==='ADMIN'&&(bool)$account['acesso_duplo'];
    }
}
